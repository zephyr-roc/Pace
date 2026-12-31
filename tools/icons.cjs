// Only needed when redesigning the icons. Uses the optional 'sharp' npm package.
const sharp = require("sharp");
const path = require("node:path");
async function icons() {
  for (const [name, sizes] of [["pace", [48,96,128,256,512]], ["toolbar", [16,19,32,38,48,64]]]) {
    for (const size of sizes) {
      await sharp(path.join(__dirname, name + ".svg"), {density: 288})
        .resize(size, size).png().toFile(path.join(__dirname, "..", "Extension", "icons", name + "-" + size + ".png"));
    }
  }
}
icons().catch(error => { console.error(error); process.exitCode = 1; });
