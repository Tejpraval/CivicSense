import re

# 1. Update PHASE_6_LITERATURE_REVIEW.md
with open('CivicSense/docs/research/phase-6/PHASE_6_LITERATURE_REVIEW.md', 'r', encoding='utf-8') as f:
    lit = f.read()

target = "*Query Embedding:* $O(L^2 \\cdot d + L \\cdot d^2)$ per layer, where $L$ is token length ($L \\le 128$) and $d = 384$."

replacement = """*Query Embedding Complexity:*
       - *Multi-Head Self-Attention Computation:* Within each Transformer layer, computing the scaled dot-product attention matrix $\\text{softmax}(QK^T / \\sqrt{d_k})V$ involves matrix multiplications of $(L \\times d)$ with $(d \\times L)$ and $(L \\times L)$ with $(L \\times d)$, which has computational complexity **$O(L^2 \\cdot d)$** (strictly quadratic in token sequence length $L$, where $L \\le 128$).
       - *Linear Projections and Feed-Forward Network:* The projection matrices ($W_Q, W_K, W_V, W_O$) and two-layer feed-forward network ($d \\rightarrow d_{\\text{ffn}} \\rightarrow d$, where $d_{\\text{ffn}} = 4d$) require $O(L \\cdot d^2)$ operations per layer.
       - *Complete Query-Encoding Forward Pass:* Summing across all $N_{\\text{layers}}$ Transformer layers (where $N_{\\text{layers}} = 6$ for `all-MiniLM-L6-v2` and $d = 384$), the complete forward query-encoding complexity across the full network is:
         $$\\mathcal{O}\\left(N_{\\text{layers}} \\cdot (L^2 \\cdot d + L \\cdot d^2)\\right)$$
         which explicitly distinguishes the quadratic attention matrix computation term $O(N_{\\text{layers}} \\cdot L^2 \\cdot d)$ from the complete forward encoding pass."""

if target in lit:
    lit = lit.replace(target, replacement)
    print("Replaced query embedding in Literature Review")
else:
    print("Could not find target query embedding in Literature Review")

with open('CivicSense/docs/research/phase-6/PHASE_6_LITERATURE_REVIEW.md', 'w', encoding='utf-8') as f:
    f.write(lit)

# 2. Update PHASE_6_RESEARCH_GAP_ANALYSIS.md
with open('CivicSense/docs/research/phase-6/PHASE_6_RESEARCH_GAP_ANALYSIS.md', 'r', encoding='utf-8') as f:
    gap = f.read()

gap = gap.replace('Stage 5 Stress Test (EXP-01, $N=50$): Strict step-function confirmed', 'Stage 5 Stress Test (EXP-04, $N=220$): Strict step-function confirmed')
gap = gap.replace('EXP-01 step-function verified', 'EXP-04 step-function verified ($N=220$)')
gap = gap.replace('Stage 5 Stress Test (EXP-05, $N=60$): 60/60 missing telemetry records', 'Stage 5 Stress Test (EXP-03, $N=60$): 60/60 missing telemetry records')
gap = gap.replace('($0/60$ FLR in EXP-05)', '($0/60$ FLR in EXP-03)')

with open('CivicSense/docs/research/phase-6/PHASE_6_RESEARCH_GAP_ANALYSIS.md', 'w', encoding='utf-8') as f:
    f.write(gap)
print("Updated Gap Analysis")

# 3. Update PHASE_6_NOVELTY_ASSESSMENT.md
with open('CivicSense/docs/research/phase-6/PHASE_6_NOVELTY_ASSESSMENT.md', 'r', encoding='utf-8') as f:
    nov = f.read()

nov = nov.replace('($0/60$ in EXP-05; $0/25$ in Stage 4)', '($0/60$ in EXP-03; $0/25$ in Stage 4)')
nov = nov.replace('EXP-01 ($N=50$)', 'EXP-04 ($N=220$)')
nov = nov.replace('EXP-01', 'EXP-04')

with open('CivicSense/docs/research/phase-6/PHASE_6_NOVELTY_ASSESSMENT.md', 'w', encoding='utf-8') as f:
    f.write(nov)
print("Updated Novelty Assessment")

