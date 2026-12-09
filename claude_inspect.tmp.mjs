import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const d = await io.read(f); const r = d.getRoot();
  console.log(f.split('/').pop(), 'nodes', r.listNodes().map(n=>n.getName()).join(','), '| mats', r.listMaterials().map(m=>m.getName()+':'+m.getBaseColorFactor().map(v=>v.toFixed(2)).join('/')).join(' '), '| tex', r.listTextures().length, '| verts', r.listMeshes().reduce((a,m)=>a+m.listPrimitives().reduce((b,p)=>b+p.getAttribute('POSITION').getCount(),0),0));
}
