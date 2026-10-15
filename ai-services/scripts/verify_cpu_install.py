"""
CivicSense Build-Time Verification: CPU-Only PyTorch Guard

Verifies that the installed PyTorch build matches the intended CPU-only pinned version (e.g. 2.5.1+cpu),
that CUDA compilation is disabled, and that no bloated NVIDIA/CUDA runtime wheels were installed.
Exits with code 1 if any CUDA dependency or version mismatch is detected, aborting the build.
"""

import sys
import os
import importlib.metadata

DEFAULT_EXPECTED_VERSION = "2.5.1+cpu"


def verify_cpu_install():
    try:
        import torch
    except ImportError as e:
        print(f"[FAIL] PyTorch is not installed: {e}", file=sys.stderr)
        sys.exit(1)

    print(f"[CHECK] Installed PyTorch Version: {torch.__version__}")
    print(f"[CHECK] torch.version.cuda: {torch.version.cuda}")
    print(f"[CHECK] torch.cuda.is_available(): {torch.cuda.is_available()}")

    # 1. Enforce specific pinned PyTorch version
    # Allows overriding via CLI argument (e.g. `python scripts/verify_cpu_install.py 2.5.1+cpu`)
    # or env var EXPECTED_TORCH_VERSION. Passing '--any-version' skips version equality check.
    expected_version = DEFAULT_EXPECTED_VERSION
    if len(sys.argv) > 1:
        arg = sys.argv[1].strip()
        if arg in ("--any-version", "--skip-version-check"):
            expected_version = None
        else:
            expected_version = arg
    elif os.getenv("EXPECTED_TORCH_VERSION"):
        expected_version = os.getenv("EXPECTED_TORCH_VERSION")

    if expected_version:
        if torch.__version__ != expected_version:
            print(
                f"[FAIL] PyTorch version mismatch: expected '{expected_version}', but found '{torch.__version__}'. "
                f"Ensure the build command pinned torch=={expected_version}.",
                file=sys.stderr,
            )
            sys.exit(1)
        print(f"[CHECK] PyTorch version matches expected pin: {expected_version}")
    else:
        print("[CHECK] Version check skipped via flag; verifying CPU-only build.")

    # 2. Enforce that torch was compiled without CUDA
    if torch.version.cuda is not None:
        print(
            f"[FAIL] PyTorch was compiled with CUDA support ({torch.version.cuda}). CPU-only build required.",
            file=sys.stderr,
        )
        sys.exit(1)

    if torch.cuda.is_available():
        print("[FAIL] torch.cuda.is_available() returned True. CPU-only build required.", file=sys.stderr)
        sys.exit(1)

    # 3. Enforce zero nvidia-* CUDA runtime packages in environment
    cuda_package_prefixes = (
        "nvidia-cuda",
        "nvidia-cudnn",
        "nvidia-cublas",
        "nvidia-cufft",
        "nvidia-curand",
        "nvidia-cusolver",
        "nvidia-cusparse",
        "nvidia-nccl",
        "nvidia-nvtx",
        "nvidia-nvshmem",
    )

    cuda_packages = [
        dist.metadata["Name"]
        for dist in importlib.metadata.distributions()
        if any(dist.metadata["Name"].lower().startswith(prefix) for prefix in cuda_package_prefixes)
    ]

    if cuda_packages:
        print(f"[FAIL] NVIDIA CUDA runtime packages detected in environment: {cuda_packages}", file=sys.stderr)
        sys.exit(1)

    print("[PASS] Build-time verification successful: Deterministic CPU-only PyTorch confirmed with zero CUDA runtime dependencies.")


if __name__ == "__main__":
    verify_cpu_install()
