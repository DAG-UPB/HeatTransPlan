# -- Project information -------------------------------------------------------
project = "HeatTransPlan"
copyright = "2024, HeatTransPlan Contributors"
author = "HeatTransPlan Contributors"

# -- General configuration -----------------------------------------------------
import os
import sys

sys.path.insert(0, os.path.abspath("_ext"))

extensions = [
    "symbol_tips",  # hover a formula symbol to see what it means
    "ai_briefing",  # "What the AI assistant gets", filled from the MCP server's code
    "myst_parser",
    "sphinx_togglebutton",
    "sphinx_copybutton",
    "sphinxcontrib.mermaid",
]

# MyST options
myst_enable_extensions = [
    "dollarmath",       # inline $...$ and display $$...$$ LaTeX
    "colon_fence",      # ::: directives
    "deflist",          # definition lists
]
myst_fence_as_directive = ["mermaid"]


# Source file suffixes
source_suffix = {
    ".rst": "restructuredtext",
    ".md": "markdown",
}

# -- HTML output ---------------------------------------------------------------
html_theme = "sphinx_book_theme"
html_title = "HeatTransPlan — Calculation Logic"
html_theme_options = {
    "repository_url": "https://github.com/DAG-UPB/HeatTransPlan",
    "use_repository_button": True,
    "show_toc_level": 2,
    "navigation_with_keys": True,
}
html_static_path = ["_static"]

# MathJax and Mermaid come from the site itself, not from a CDN (jsdelivr would
# get every reader's address). docs/Dockerfile puts them into _static/vendor/
# (scripts/fetch_docs_vendor.py); without them (a plain local build) the CDN
# is used as before.
_vendor = os.path.join(os.path.dirname(__file__), "_static", "vendor")
if os.path.exists(os.path.join(_vendor, "mathjax", "tex-mml-chtml.js")):
    mathjax_path = "vendor/mathjax/tex-mml-chtml.js"
if os.path.exists(os.path.join(_vendor, "mermaid", "mermaid.esm.min.mjs")):
    mermaid_use_local = "_static/vendor/mermaid/mermaid.esm.min.mjs"
html_css_files = ["custom.css"]

# Toggle-button defaults: collapsed by default, show "▶ Show code" hint
togglebutton_hint = "Show implementation"
togglebutton_hint_hide = "Hide implementation"

# Code copy button — skip the prompt character
copybutton_prompt_text = r">>> |\.\.\. "
copybutton_prompt_is_regexp = True

# Don't complain about missing includes from backend source
# _generated/ is not a page of the site (no page links or includes it).
exclude_patterns = ["_build", "_generated", "Thumbs.db", ".DS_Store"]
