"""Create the standalone temporary-install ZIP. No third-party dependencies."""
from pathlib import Path
import json
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "Extension"
config = json.loads((EXT / "manifest.json").read_text(encoding="utf-8"))
files = {"manifest.json", config["action"]["default_popup"], "popup.css", "popup.js"}
files.update(config["icons"].values())
files.update(config["action"]["default_icon"].values())
for script in config["content_scripts"]:
    files.update(script["js"])
    files.update(script.get("css", []))
paths = {name: EXT / name for name in files}
paths["LICENSE.txt"] = ROOT / "LICENSE"
output = ROOT / "dist" / f'Pace-Safari-{config["version"]}.zip'
output.parent.mkdir(exist_ok=True)
with ZipFile(output, "w") as archive:
    for name, file in sorted(paths.items()):
        entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        entry.compress_type = ZIP_DEFLATED
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, file.read_bytes())
with ZipFile(output, "r") as check:
    if check.testzip() is not None or set(check.namelist()) != set(paths):
        raise RuntimeError("Invalid Safari extension archive")
print(output)
