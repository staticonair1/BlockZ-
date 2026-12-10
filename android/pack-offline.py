#!/usr/bin/env python3
"""Package the existing Vite entry point as a self-contained offline document."""
import base64
import hashlib
import pathlib
import re
import sys
from html.parser import HTMLParser

root = pathlib.Path(sys.argv[1])
output = pathlib.Path(sys.argv[2])
document = (root / "index.html").read_text(encoding="utf-8")
script_tag = re.compile(r'<script\b(?=[^>]*\btype="module")[^>]*\bsrc="(\./assets/[A-Za-z0-9._-]+\.js)"[^>]*>\s*</script>', re.I)
style_tag = re.compile(r'<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="(\./assets/[A-Za-z0-9._-]+\.css)"[^>]*>', re.I)
scripts = script_tag.findall(document)
styles = style_tag.findall(document)
if len(scripts) != 1 or len(styles) != 1:
    raise SystemExit("Vite must produce one local script entry and one local stylesheet.")
module = (root / scripts[0]).read_text(encoding="utf-8")
css = (root / styles[0]).read_text(encoding="utf-8")
if re.search(r'</script', module, re.I) or re.search(r'</style', css, re.I):
    raise SystemExit("The Vite bundle cannot safely be embedded in the Android build.")
if re.search(r'url\(\s*["\']?(?!data:|#)[^)"\']+\)', css, re.I):
    # This project currently uses only inline CSS/canvas graphics. Reject a
    # future external CSS asset rather than shipping a silently broken APK.
    raise SystemExit("Unexpected CSS asset: it must be embedded for Android offline.")
remaining = {p.resolve() for p in (root / "assets").rglob("*") if p.is_file()}
expected = {(root / p).resolve() for p in scripts + styles}
if remaining != expected:
    raise SystemExit("Unexpected Vite chunks/assets; adapt the offline packer before shipping: " +
                     ", ".join(sorted(p.name for p in remaining - expected)))
script_sha = base64.b64encode(hashlib.sha256(module.encode("utf-8")).digest()).decode("ascii")
policy = (
    "default-src 'none'; script-src 'sha256-" + script_sha +
    "'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; "
    "font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'"
)
document = document.replace("<head>", '<head>\n    <meta http-equiv="Content-Security-Policy" content="' + policy + '">', 1)
document = script_tag.sub(lambda _: '<script type="module">' + module + '</script>', document)
document = style_tag.sub(lambda _: '<style>' + css + '</style>', document)


class CheckEmbedded(HTMLParser):
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        for key in ("src", "href", "poster", "action", "srcset"):
            value = values.get(key)
            if value and not value.startswith(("data:", "#")):
                raise ValueError(f"{tag} {key} must not fetch a separate resource: {value}")


CheckEmbedded().feed(document)
output.write_text(document, encoding="utf-8")
print("Packaged offline HTML:", len(document.encode("utf-8")), "bytes")
