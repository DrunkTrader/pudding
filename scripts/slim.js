// Runs while packaging. Electron ships graphics-card libraries that never load, because main.js turns hardware acceleration off.
const fs = require('node:fs'), path = require('node:path');
const UNUSED = ['dxcompiler.dll', 'dxil.dll', 'd3dcompiler_47.dll', 'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll'];
module.exports = ({ appOutDir }) => { for (const file of UNUSED) fs.rmSync(path.join(appOutDir, file), { force: true }); };
