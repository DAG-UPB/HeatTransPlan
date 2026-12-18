"""Fetch MathJax and Mermaid into docs/_static/vendor/ for the docs build, so
the documentation site serves them itself instead of loading them from a CDN
(which would get every reader's address). Run by docs/Dockerfile at build
time; the files are not kept in the repository (docs/_static/vendor/ is
ignored).

    python scripts/fetch_docs_vendor.py
"""

import io
import os
import shutil
import sys
import tarfile
import urllib.request

# Pinned versions: MathJax 3 serves its fonts from its own folder (MathJax 4
# loads them from a CDN); Mermaid as sphinxcontrib-mermaid uses it.
PACKAGES = {
    "mathjax": ("https://registry.npmjs.org/mathjax/-/mathjax-3.2.2.tgz", "package/es5/"),
    "mermaid": ("https://registry.npmjs.org/mermaid/-/mermaid-11.12.1.tgz", "package/dist/"),
}

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "_static", "vendor")


def fetch(name: str, url: str, prefix: str) -> None:
    dest = os.path.join(ROOT, name)
    shutil.rmtree(dest, ignore_errors=True)
    data = urllib.request.urlopen(url, timeout=120).read()
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for m in tar.getmembers():
            if not m.isfile() or not m.name.startswith(prefix):
                continue
            rel = m.name[len(prefix):]
            if ".." in rel.split("/") or rel.startswith("/"):
                continue
            out = os.path.join(dest, rel)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with tar.extractfile(m) as src, open(out, "wb") as dst:
                shutil.copyfileobj(src, dst)
    print(f"{name}: {url} -> {dest}")


if __name__ == "__main__":
    for name, (url, prefix) in PACKAGES.items():
        fetch(name, url, prefix)
    sys.exit(0)
