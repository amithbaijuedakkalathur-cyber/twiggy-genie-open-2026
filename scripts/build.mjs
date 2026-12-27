import { build } from 'esbuild';
import fs from 'node:fs/promises';
const template=await fs.readFile('web/index.html','utf8');
await fs.mkdir('dist',{recursive:true});
async function frontend(designPreview,output){
 const result=await build({entryPoints:['web/app.tsx'],bundle:true,minify:true,format:'iife',platform:'browser',target:'es2022',jsx:'automatic',loader:{'.webp':'dataurl'},define:{__DESIGN_PREVIEW__:String(designPreview),'process.env.NODE_ENV':'"production"'},write:false,outfile:'dist/web.js'});
 const js=result.outputFiles.find(f=>f.path.endsWith('.js')).text;
 const css=result.outputFiles.find(f=>f.path.endsWith('.css')).text;
 await fs.writeFile(output,template.replace('/*__CSS__*/',()=>css).replace('/*__JS__*/',()=>js.replace(/<\/script/gi,'<\\/script')));
}
await frontend(false,'dist/app.html');
await frontend(true,'dist/design-preview.html');
await build({entryPoints:['src/index.ts'],bundle:true,minify:true,platform:'browser',format:'esm',target:'es2022',loader:{'.html':'text'},outfile:'dist/worker.js'});
