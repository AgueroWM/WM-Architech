const fs = require('node:fs');
const sharp = require('C:/nvm4w/nodejs/node_modules/openclaw/node_modules/sharp');

async function prepare() {
  const source = fs.readFileSync('C:/Users/doccr/Downloads/7a57f971f4021f8f908ce38bc3426755.glb');
  const jsonLength = source.readUInt32LE(12);
  const json = JSON.parse(source.subarray(20, 20 + jsonLength));
  const binary = source.subarray(28 + jsonLength);
  const imageViews = new Set(json.images.map(image => image.bufferView));
  const chunks = [];
  let offset = 0;
  for (const [index, view] of json.bufferViews.entries()) {
    let data = binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
    if (imageViews.has(index)) {
      const image = json.images.find(image => image.bufferView === index);
      const baseColor = image.name === 'texture_pbr_20250901';
      data = await sharp(data).resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).jpeg({quality:baseColor ? 93 : 96,chromaSubsampling:'4:4:4'}).toBuffer();
      image.mimeType = 'image/jpeg';
    }
    view.byteOffset = offset;
    view.byteLength = data.length;
    const padded = Buffer.alloc(Math.ceil(data.length / 4) * 4);
    data.copy(padded);
    chunks.push(padded);
    offset += padded.length;
  }
  json.buffers[0].byteLength = offset;
  const rawJson = Buffer.from(JSON.stringify(json));
  const paddedJson = Buffer.alloc(Math.ceil(rawJson.length / 4) * 4, 32);
  rawJson.copy(paddedJson);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67,0);
  header.writeUInt32LE(2,4);
  header.writeUInt32LE(28+paddedJson.length+offset,8);
  header.writeUInt32LE(paddedJson.length,12);
  header.writeUInt32LE(0x4e4f534a,16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(offset,0);
  binHeader.writeUInt32LE(0x004e4942,4);
  const result = Buffer.concat([header,paddedJson,binHeader,...chunks]);
  fs.writeFileSync('outputs/site-local/public/assets/maison-web.glb',result);
  console.log({sourceBytes:source.length,webBytes:result.length});
}
prepare().catch(error=>{ console.error(error);process.exitCode=1; });
