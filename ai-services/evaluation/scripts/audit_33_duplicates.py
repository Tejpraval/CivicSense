import json
import glob
from collections import Counter

with open('CivicSense/ai-services/evaluation/reports/held_out_test_predictions.json', 'r') as f:
    preds = json.load(f)

dup_preds = [p for p in preds if p['modality_type'] == 'CLEAR_DUPLICATE']
print(f"Total duplicate predictions in held_out_test: {len(dup_preds)}")

batch_files = sorted(glob.glob('CivicSense/ai-services/evaluation/dataset/civic_eval_public_batch_*_50.json'))
case_map = {}
for p in batch_files:
    with open(p, 'r') as f:
        data = json.load(f)
    for c in data['cases']:
        case_map[c['case_id']] = c

portals = Counter()
localities = Counter()
batch_counts = Counter()

print("\n--- DETAILED AUDIT OF ALL 33 DUPLICATE CASES IN HELD_OUT_TEST ---")
for idx, p in enumerate(dup_preds):
    cid = p['case_id']
    raw_case = case_map.get(cid, {})
    meta = raw_case.get('metadata', {})
    target = raw_case.get('target_report', {})
    ground_truth = raw_case.get('ground_truth', {})
    portal = meta.get('portal_dataset_id')
    locality = meta.get('urban_locality')
    source_url = meta.get('original_source_url')
    publisher = meta.get('publisher')
    source_ref = meta.get('source_reference')
    rationale = ground_truth.get('rationale')
    
    portals[portal] += 1
    localities[locality] += 1
    batch_counts[p['batch']] += 1
    
    print(f"#{idx+1:02d} ID: {cid} | Batch: {p['batch']} | Portal: {portal} | Locality: {locality}")
    print(f"     Title: {target.get('title')}")
    print(f"     Address: {target.get('address')} | Coords: {target.get('coordinates')}")
    print(f"     Publisher: {publisher}")
    print(f"     Source Ref: {source_ref} | URL: {source_url}")
    print(f"     Rationale: {rationale}")
    print(f"     Predicted: {p['predicted_decision']} (Correct: {p['is_correct']}) | Score: {p.get('top_score')} | Dist: {p.get('top_distance_meters')}m\n")

print("--- SUMMARY STATISTICS ---")
print("Portal Counts:", portals)
print("Locality Counts:", localities)
print("Batch Counts:", batch_counts)

