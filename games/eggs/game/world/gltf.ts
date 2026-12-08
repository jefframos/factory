// gltf.ts: the one GLTFLoader for eggs' own models. tools/build-assets.mjs packs them with meshopt (quantized
// geometry, about half the download), so the loader needs the decoder.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
