import json
import glob
from collections import Counter
import numpy as np

print("=== 1. AUDITING BATCH COMPOSITION & PORTALS ===")
batch_files = sorted(glob.glob("CivicSense/ai-services/evaluation/dataset/civic_eval_public_batch_*_50.json"))
print(f"Total batch files: {len(batch_files)}")

portal_names = {
    'v6vf-nfxy': 'Chicago 311',
    'vw6y-z8j6': 'San Francisco 311',
    'erm2-nwe9': 'NYC 311'
}

all_cases = []
for p in batch_files:
    with open(p, 'r') as f:
        data = json.load(f)
    cases = data['cases']
    all_cases.extend(cases)
    counts = Counter(c['metadata']['portal_dataset_id'] for c in cases)
    print(f"{data['name']}: Total={len(cases)}, Chi={counts['v6vf-nfxy']}, SF={counts['vw6y-z8j6']}, NYC={counts['erm2-nwe9']}")

print(f"\nTotal Cases Ingested: {len(all_cases)}")
portal_overall = Counter(c['metadata']['portal_dataset_id'] for c in all_cases)
for k, v in portal_overall.items():
    print(f"  {portal_names.get(k, k)} ({k}): {v} records ({v/len(all_cases)*100:.2f}%)")

print("\n=== 2. FIELD AVAILABILITY BY MUNICIPAL PORTAL ===")
for portal_id, portal_name in portal_names.items():
    portal_cases = [c for c in all_cases if c['metadata']['portal_dataset_id'] == portal_id]
    print(f"\n--- {portal_name} ({portal_id}, N={len(portal_cases)}) ---")
    
    # Coordinates availability
    has_coords = sum(1 for c in portal_cases if c['target_report'].get('coordinates') is not None)
    null_coords = sum(1 for c in portal_cases if c['target_report'].get('coordinates') is None)
    print(f"  Target Coordinates: present={has_coords}, null={null_coords} ({null_coords/len(portal_cases)*100:.1f}%)")
    
    # Raw source record fields
    snapshots = [c['metadata'].get('source_record_snapshot', {}) for c in portal_cases]
    sample_snapshot = snapshots[0] if snapshots else {}
    print(f"  Sample Raw Snapshot Keys ({len(sample_snapshot)} keys): {list(sample_snapshot.keys())[:15]}")
    
    # Check free-text citizen narrative vs standardized category description
    sample_targets = [c['target_report'] for c in portal_cases[:3]]
    for idx, st in enumerate(sample_targets):
        print(f"    Sample target {idx+1} description: {st.get('description')}")
        print(f"    Sample target {idx+1} title: {st.get('title')}")
        print(f"    Sample target {idx+1} category: {st.get('category')}")
    
    # Check vision / photos
    media_in_snapshot = 0
    for s in snapshots:
        if any('media' in k.lower() or 'photo' in k.lower() or 'url' in k.lower() for k in s.keys()):
            # check if it actually has a non-null media url
            for k in s.keys():
                if ('media' in k.lower() or 'photo' in k.lower()) and s[k]:
                    media_in_snapshot += 1
                    break
    print(f"  Raw Photo / Media URLs in snapshot: {media_in_snapshot}/{len(portal_cases)}")

    # Check administrative duplicate links in raw source
    has_dup_link = 0
    for s in snapshots:
        if s.get('duplicate') is True or s.get('parent_sr_number') or s.get('parent_record'):
            has_dup_link += 1
    print(f"  Official Administrative Duplicate Linkage in raw snapshot: {has_dup_link}/{len(portal_cases)}")

print("\n=== 3. HELD-OUT TEST (N=240) EXACT NUMERICAL RECOMPUTATION ===")
with open('CivicSense/ai-services/evaluation/reports/held_out_test_predictions.json', 'r') as f:
    preds = json.load(f)

print(f"Loaded held_out_test_predictions.json: {len(preds)} records")

# Match with all_cases to get portal_dataset_id for each held-out record
case_map = {c['case_id']: c for c in all_cases}

probs = np.array([p['calibrated_duplicate_probability'] for p in preds], dtype=np.float64)
labels = np.array([1 if p['modality_type'] == 'CLEAR_DUPLICATE' else 0 for p in preds], dtype=np.int32)

brier_exact = float(np.mean((probs - labels)**2))
print(f"Exact Brier Score: {brier_exact:.10f} -> rounded: {brier_exact:.4f}")

# 10 equal-width bins
bin_edges = np.linspace(0.0, 1.0, 11)
ece_sum = 0.0
print("\nBin-by-Bin Calibration Details:")
for i in range(10):
    low, high = bin_edges[i], bin_edges[i+1]
    mask = (probs >= low) & (probs <= high if i == 9 else probs < high)
    n = int(np.sum(mask))
    if n > 0:
        mean_p = float(np.mean(probs[mask]))
        mean_y = float(np.mean(labels[mask]))
        gap = abs(mean_y - mean_p)
        contrib = (n / len(labels)) * gap
        ece_sum += contrib
        y_pos = int(np.sum(labels[mask]))
        print(f"  Bin {i+1} [{low:.1f}, {high:.1f}): Count={n}, Positives={y_pos}/{n} ({mean_y:.8f}), Mean Prob={mean_p:.8f}, Gap={gap:.8f}, Contrib={contrib:.8f}")
    else:
        print(f"  Bin {i+1} [{low:.1f}, {high:.1f}): Count=0, Gap=0.0")

print(f"\nExact ECE: {ece_sum:.10f} -> rounded: {ece_sum:.4f}")

# Reconcile city breakdown in held-out predictions
held_out_portals = Counter(case_map[p['case_id']]['metadata']['portal_dataset_id'] for p in preds)
print("\nHeld-Out Portal Distribution:")
for k, v in held_out_portals.items():
    p_cases = [p for p in preds if case_map[p['case_id']]['metadata']['portal_dataset_id'] == k]
    acc = sum(1 for p in p_cases if p['is_correct']) / len(p_cases)
    non_dup = [p for p in p_cases if p['modality_type'] != 'CLEAR_DUPLICATE']
    flr = sum(1 for p in non_dup if p['predicted_decision'] == 'ATTACH_TO_EXISTING_INCIDENT') / len(non_dup)
    dups = [p for p in p_cases if p['modality_type'] == 'CLEAR_DUPLICATE']
    rec = sum(1 for p in dups if p['predicted_decision'] == 'ATTACH_TO_EXISTING_INCIDENT') / len(dups) if dups else 0.0
    print(f"  {portal_names.get(k, k)}: N={len(p_cases)}, Correct={sum(1 for p in p_cases if p['is_correct'])}, Acc={acc*100:.2f}%, FLR={flr*100:.2f}%, DupRecall={rec*100:.2f}% ({sum(1 for p in dups if p['predicted_decision'] == 'ATTACH_TO_EXISTING_INCIDENT')}/{len(dups)})")

# Reconcile Batch 01-04 vs 05-08 vs 09-12 breakdown in held-out
print("\nBatch Quad Breakdown in Held-Out (Batches 01-04, 05-08, 09-12):")
for quad_name, b_list in [('Batches 01–04', ['01', '02', '03', '04']), ('Batches 05–08', ['05', '06', '07', '08']), ('Batches 09–12', ['09', '10', '11', '12'])]:
    q_preds = [p for p in preds if p['batch'] in b_list]
    acc = sum(1 for p in q_preds if p['is_correct']) / len(q_preds)
    non_dup = [p for p in q_preds if p['modality_type'] != 'CLEAR_DUPLICATE']
    flr = sum(1 for p in non_dup if p['predicted_decision'] == 'ATTACH_TO_EXISTING_INCIDENT') / len(non_dup)
    dups = [p for p in q_preds if p['modality_type'] == 'CLEAR_DUPLICATE']
    rec = sum(1 for p in dups if p['predicted_decision'] == 'ATTACH_TO_EXISTING_INCIDENT') / len(dups) if dups else 0.0
    print(f"  {quad_name}: N={len(q_preds)}, Correct={sum(1 for p in q_preds if p['is_correct'])}, Acc={acc*100:.2f}%, FLR={flr*100:.2f}%, DupRecall={rec*100:.2f}% ({sum(1 for p in dups if p['predicted_decision'] == 'ATTACH_TO_EXISTING_INCIDENT')}/{len(dups)})")

