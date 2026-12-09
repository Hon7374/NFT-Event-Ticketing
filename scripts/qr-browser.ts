import type { Page } from 'playwright';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

export async function qrFixture(name: string, data: Buffer | string) {
  const base = process.env.NFTICKET_QR_EVIDENCE;
  if (!base) return;
  const dir = resolve(base,process.argv.includes('--built') ? 'built' : 'dev');
  await mkdir(dir,{recursive:true});
  await writeFile(resolve(dir,name),data);
}
export async function imageProof(page: Page, raw: string) {
  const markup = renderToStaticMarkup(createElement(QRCodeSVG, {
    xmlns: 'http://www.w3.org/2000/svg', value: raw, size: 1, level: 'M', marginSize: 4, shapeRendering: 'crispEdges',
  }));
  const viewBox = /viewBox="0 0 (\d+) \d+"/.exec(markup);
  assert.ok(viewBox, 'Expected the QR module count in its SVG viewBox');
  // Keep every QR module aligned to an integer pixel grid when Chromium converts the fixture to PNG.
  const pixels = Number(viewBox[1]) * 8;
  const svg = markup.replace(/\b(height|width)="1"/g, `$1="${pixels}"`);
  return convert(page,Buffer.from(svg),'image/svg+xml','image/png');
}
async function convert(page: Page, data: Buffer, source: string, mime: string, blank=false) {
  const result = await page.evaluate(async ({url,mime,blank}) => {
    const img=new Image(); img.src=url; await img.decode();
    const c=document.createElement('canvas'); c.width=img.width; c.height=img.height;
    const ctx=c.getContext('2d')!; ctx.fillStyle='white'; ctx.fillRect(0,0,c.width,c.height);
    if (!blank) ctx.drawImage(img,0,0);
    return c.toDataURL(mime,0.95);
  },{url:'data:'+source+';base64,'+data.toString('base64'),mime,blank});
  assert.ok(result.startsWith('data:'+mime+';base64,'));
  return Buffer.from(result.split(',')[1]!,'base64');
}
export async function formats(page: Page, png: Buffer, raw: string) {
  const upload=page.getByLabel('Chọn ảnh QR từ máy');
  const verify=page.getByRole('button',{name:'Kiểm tra vé',exact:true});
  const submit=page.getByRole('button',{name:'Xác nhận check-in qua MetaMask',exact:true});
  const imported=async () => {await page.waitForFunction(v=>document.querySelector('textarea')?.value===v,raw);};
  await qrFixture('download.png',png);
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  for (const format of ['jpeg','webp']) {
    const mime='image/'+format, data=await convert(page,png,'image/png',mime);
    await qrFixture('ticket.'+format,data);
    await upload.setInputFiles({name:'ticket.'+format,mimeType:mime,buffer:data}); await imported();
    await verify.click();await submit.waitFor();
  }
  const wrongSize=Buffer.from(png);wrongSize.writeUInt32BE(8193,16);
  const blank=await convert(page,png,'image/png','image/png',true);
  await qrFixture('blank.png',blank); await qrFixture('invalid-image.txt','invalid image');
  for (const [data,mime,reason] of [
    [blank,'image/png','Không tìm thấy mã QR'],[wrongSize,'image/png','Độ phân giải quá lớn'],
    [Buffer.alloc(10*1024*1024+1),'image/png','Ảnh quá lớn'],[png,'image/jpeg','Không đọc được mã QR'],
    [Buffer.alloc(0),'image/png','tệp rỗng']
  ] as const) {
    await upload.setInputFiles({name:'input.png',mimeType:mime,buffer:data});
    await page.getByRole('alert').filter({hasText:reason}).waitFor();
    assert.equal(await submit.count(),0); assert.equal(await verify.isEnabled(),false);
  }
  const limit=Buffer.alloc(10*1024*1024);png.copy(limit);
  await upload.setInputFiles({name:'limit.png',mimeType:'image/png',buffer:limit});await imported();
}
