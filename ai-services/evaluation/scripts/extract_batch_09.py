#!/usr/bin/env python3
"""
CivicSense Phase 5.2B.7: Standalone Extraction Runner for Batch 09
Validates and regenerates Batch 09 dataset and runs its test suite.
"""
import os
import sys
import subprocess

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ORCHESTRATOR_PATH = os.path.join(SCRIPT_DIR, "master_expansion_orchestrator.py")

def main():
    print(f"Running batch extraction for Batch 09 via Master Orchestrator...")
    cmd = [sys.executable, ORCHESTRATOR_PATH, "--batch", "09"]
    res = subprocess.run(cmd)
    sys.exit(res.returncode)

if __name__ == "__main__":
    main()
