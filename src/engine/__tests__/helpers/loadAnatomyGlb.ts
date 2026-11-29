import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { Scene, Mesh, BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from 'three';

const require = createRequire(import.meta.url);

/** Decodes public/models/anatomy_rigged.glb (Draco) into a plain Three.js Scene for Node-side tests. */
export async function loadAnatomyGlbScene(): Promise<Scene> {
    const glbPath = path.resolve(__dirname, '../../../../public/models/anatomy_rigged.glb');
    if (!fs.existsSync(glbPath)) throw new Error('GLB missing');

    const dracoPath = path.resolve(__dirname, '../../../../node_modules/three/examples/jsm/libs/draco/draco_decoder.js');
    const dracoCode = fs.readFileSync(dracoPath, 'utf8');
    const dracoFactory = new Function('require', '__dirname', '__filename', `${dracoCode}\nreturn DracoDecoderModule;`)(
      require,
      path.dirname(dracoPath),
      dracoPath
    );

    const buf = fs.readFileSync(glbPath);
    // Parse binary GLB header
    const magic = buf.readUInt32LE(0);
    if (magic !== 0x46546c67) throw new Error('bad glb');
    const jsonChunkLen = buf.readUInt32LE(12);
    const jsonStr = buf.toString('utf8', 20, 20 + jsonChunkLen);
    const gltfJson = JSON.parse(jsonStr);

    const binChunkOffset = 20 + jsonChunkLen + 8;
    const binChunkLen = buf.readUInt32LE(20 + jsonChunkLen);
    const binBuffer = buf.subarray(binChunkOffset, binChunkOffset + binChunkLen);

    const decoderModule = await dracoFactory();

    const scene = new Scene();

    for (const node of gltfJson.nodes || []) {
      if (node.mesh === undefined) continue;
      const meshDef = gltfJson.meshes[node.mesh];
      if (!meshDef || !meshDef.primitives || meshDef.primitives.length === 0) continue;
      const prim = meshDef.primitives[0];

      const geo = new BufferGeometry();
      const dracoExt = prim.extensions?.KHR_draco_mesh_compression;

      if (dracoExt) {
        const bv = gltfJson.bufferViews[dracoExt.bufferView];
        const byteOffset = bv.byteOffset || 0;
        const byteLength = bv.byteLength;
        const compressedData = binBuffer.subarray(byteOffset, byteOffset + byteLength);

        const decoder = new decoderModule.Decoder();
        const decodeBuffer = new decoderModule.DecoderBuffer();
        decodeBuffer.Init(new Int8Array(compressedData), compressedData.length);

        const geometryType = decoder.GetEncodedGeometryType(decodeBuffer);
        let dracoGeo;
        if (geometryType === decoderModule.TRIANGULAR_MESH) {
          dracoGeo = new decoderModule.Mesh();
          decoder.DecodeBufferToMesh(decodeBuffer, dracoGeo);
        }

        if (dracoGeo) {
          const numPoints = dracoGeo.num_points();
          const numFaces = dracoGeo.num_faces();
          const posAttrId = dracoExt.attributes.POSITION;
          const posAttr = decoder.GetAttributeByUniqueId(dracoGeo, posAttrId);
          const posData = new decoderModule.DracoFloat32Array();
          decoder.GetAttributeFloatForAllPoints(dracoGeo, posAttr, posData);

          const positions = new Float32Array(numPoints * 3);
          for (let i = 0; i < numPoints * 3; i++) {
            positions[i] = posData.GetValue(i);
          }
          geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
          decoderModule.destroy(posData);

          const indices = new Uint32Array(numFaces * 3);
          const ia = new decoderModule.DracoInt32Array();
          for (let i = 0; i < numFaces; i++) {
            decoder.GetFaceFromMesh(dracoGeo, i, ia);
            indices[i * 3] = ia.GetValue(0);
            indices[i * 3 + 1] = ia.GetValue(1);
            indices[i * 3 + 2] = ia.GetValue(2);
          }
          geo.setIndex(new Uint32BufferAttribute(indices, 1));
          decoderModule.destroy(ia);
          decoderModule.destroy(dracoGeo);
        }
        decoderModule.destroy(decodeBuffer);
        decoderModule.destroy(decoder);
      } else if (prim.attributes?.POSITION !== undefined) {
        const acc = gltfJson.accessors[prim.attributes.POSITION];
        const bv = gltfJson.bufferViews[acc.bufferView];
        const offset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
        const count = acc.count * 3;
        const arr = new Float32Array(count);
        for (let i = 0; i < count; i++) {
          arr[i] = binBuffer.readFloatLE(offset + i * 4);
        }
        geo.setAttribute('position', new Float32BufferAttribute(arr, 3));
      }

      geo.computeVertexNormals();
      const mesh = new Mesh(geo);
      mesh.name = node.name || meshDef.name || `mesh_${node.mesh}`;
      if (node.translation) {
        mesh.position.set(node.translation[0], node.translation[1], node.translation[2]);
      }
      if (node.rotation) {
        mesh.quaternion.set(node.rotation[0], node.rotation[1], node.rotation[2], node.rotation[3]);
      }
      if (node.scale) {
        mesh.scale.set(node.scale[0], node.scale[1], node.scale[2]);
      }
      scene.add(mesh);
    }

    scene.updateMatrixWorld(true);
    return scene;
}
