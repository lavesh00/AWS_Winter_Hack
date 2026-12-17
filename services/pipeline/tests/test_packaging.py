"""The pipeline Lambdas ship as a plain zip: Python's standard library plus what the Lambda runtime has (boto3, botocore).
A top-level import of anything else would make every handler fail at import time on AWS while every unit test still passes."""
import ast
import sys
from pathlib import Path

PKG = Path(__file__).resolve().parents[1] / "thodasa"
ALLOWED_THIRD_PARTY = {"boto3", "botocore"}  # in the runtime; imported lazily anyway


def top_level_imports(path: Path) -> set[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    names: set[str] = set()
    for node in tree.body:  # module level only: a lazy import inside a function is fine
        if isinstance(node, ast.Import):
            names |= {a.name.split(".")[0] for a in node.names}
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            names.add(node.module.split(".")[0])
    return names


def test_no_module_imports_a_package_the_lambda_runtime_lacks():
    bad = {}
    for f in PKG.glob("*.py"):
        extra = {n for n in top_level_imports(f) if n not in sys.stdlib_module_names and n not in ALLOWED_THIRD_PARTY and n != "thodasa"}
        if extra:
            bad[f.name] = extra
    assert not bad, f"third-party imports at module level: {bad}"
