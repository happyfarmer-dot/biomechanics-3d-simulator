import { Material, Quaternion, Vector3, Vector4 } from 'three';
import { JOINT_ORDER } from '../data/skeletonConfig';
import { computeClavicleWorldState, computeForearmTwistState } from './kinematics';
import { getPresetHandGripModes, type HandGripMode } from './handGripPose';
import type { JointId, KinematicsResult, PoseMap, Vec3 } from '../types/biomechanics';

export const MAX_DQS_BONES = 23; // 17 joints + clavicle L/R (17,18) + elbow_hinge L/R (19,20) + forearm_mid L/R (21,22)
export const CLAVICLE_L_BONE_INDEX = 17;
export const CLAVICLE_R_BONE_INDEX = 18;
export const ELBOW_HINGE_L_BONE_INDEX = 19;
export const ELBOW_HINGE_R_BONE_INDEX = 20;
export const FOREARM_MID_L_BONE_INDEX = 21;
export const FOREARM_MID_R_BONE_INDEX = 22;
const WRIST_L_BONE_INDEX = 7;
const WRIST_R_BONE_INDEX = 10;

const DEG2RAD = Math.PI / 180;
const HAND_MUSCLE_CURL_RAD: Record<HandGripMode, [number, number, number, number]> = {
  open: [0, 0, 0, 0],
  bar: [-88 * DEG2RAD, -104 * DEG2RAD, -76 * DEG2RAD, 1],
  fist: [-95 * DEG2RAD, -110 * DEG2RAD, -82 * DEG2RAD, 1],
  ball: [-46 * DEG2RAD, -54 * DEG2RAD, -36 * DEG2RAD, 1],
};

export interface GpuDqsUniforms {
  uBoneDqReal: { value: Vector4[] };
  uBoneDqDual: { value: Vector4[] };
  uHeightScale: { value: number };
  uWristRestL: { value: Vector3 };
  uWristRestR: { value: Vector3 };
  uHandCurlL: { value: Vector4 };
  uHandCurlR: { value: Vector4 };
}

export function createGpuDqsUniforms(): GpuDqsUniforms {
  const uBoneDqReal: Vector4[] = [];
  const uBoneDqDual: Vector4[] = [];
  for (let i = 0; i < MAX_DQS_BONES; i++) {
    uBoneDqReal.push(new Vector4(0, 0, 0, 1));
    uBoneDqDual.push(new Vector4(0, 0, 0, 0));
  }
  return {
    uBoneDqReal: { value: uBoneDqReal },
    uBoneDqDual: { value: uBoneDqDual },
    uHeightScale: { value: 1.0 },
    uWristRestL: { value: new Vector3(0.271, 0.870, 0.016) },
    uWristRestR: { value: new Vector3(-0.271, 0.870, 0.016) },
    uHandCurlL: { value: new Vector4(0, 0, 0, 0) },
    uHandCurlR: { value: new Vector4(0, 0, 0, 0) },
  };
}

export function updateGpuDqsHandCurl(
  uniforms: GpuDqsUniforms,
  restPositions: Record<JointId, Vec3>,
  activePresetId: string | null | undefined
): void {
  const wL = restPositions.wrist_L;
  const wR = restPositions.wrist_R;
  uniforms.uWristRestL.value.set(wL[0], wL[1], wL[2]);
  uniforms.uWristRestR.value.set(wR[0], wR[1], wR[2]);
  const modes = getPresetHandGripModes(activePresetId);
  const cL = HAND_MUSCLE_CURL_RAD[modes.L];
  const cR = HAND_MUSCLE_CURL_RAD[modes.R];
  uniforms.uHandCurlL.value.set(cL[0], cL[1], cL[2], cL[3]);
  uniforms.uHandCurlR.value.set(cR[0], cR[1], cR[2], cR[3]);
}

const _q = new Quaternion();
const _restV = new Vector3();
const _worldV = new Vector3();
const _rotRest = new Vector3();
const _t = new Vector3();

function writeDqToUniform(
  idx: number,
  worldQuat: Quaternion,
  worldPos: Vec3,
  restPos: Vec3,
  hScale: number,
  outReal: Vector4[],
  outDual: Vector4[]
) {
  _q.copy(worldQuat).normalize();
  _restV.set(restPos[0] * hScale, restPos[1] * hScale, restPos[2] * hScale);
  _worldV.set(worldPos[0], worldPos[1], worldPos[2]);
  _rotRest.copy(_restV).applyQuaternion(_q);
  _t.copy(_worldV).sub(_rotRest);

  outReal[idx].set(_q.x, _q.y, _q.z, _q.w);
  outDual[idx].set(
    0.5 * (_t.x * _q.w + _t.y * _q.z - _t.z * _q.y),
    0.5 * (-_t.x * _q.z + _t.y * _q.w + _t.z * _q.x),
    0.5 * (_t.x * _q.y - _t.y * _q.x + _t.z * _q.w),
    0.5 * (-_t.x * _q.x - _t.y * _q.y - _t.z * _q.z)
  );
}

const _wq = new Quaternion();

export function updateGpuDqsUniforms(
  uniforms: GpuDqsUniforms,
  kinematics: KinematicsResult,
  restPositions: Record<JointId, Vec3>,
  hScale: number,
  pose: PoseMap
): void {
  uniforms.uHeightScale.value = hScale;
  const realArr = uniforms.uBoneDqReal.value;
  const dualArr = uniforms.uBoneDqDual.value;

  for (let i = 0; i < JOINT_ORDER.length; i++) {
    const jId = JOINT_ORDER[i];
    const j = kinematics.joints[jId];
    _wq.set(j.worldQuaternion[0], j.worldQuaternion[1], j.worldQuaternion[2], j.worldQuaternion[3]);
    writeDqToUniform(i, _wq, j.worldPosition, restPositions[jId], hScale, realArr, dualArr);
  }

  // Scapulohumeral Rhythm virtual bones: 17 = clavicle_L, 18 = clavicle_R
  const thoraxState = kinematics.joints.thorax;
  const clavL = computeClavicleWorldState(
    'L',
    pose,
    thoraxState,
    restPositions.shoulder_L,
    restPositions.thorax,
    hScale, 'gh');
  _wq.set(...clavL.worldQuaternion);
  writeDqToUniform(CLAVICLE_L_BONE_INDEX, _wq, clavL.worldPosition, clavL.restPosition, hScale, realArr, dualArr);

  const clavR = computeClavicleWorldState(
    'R',
    pose,
    thoraxState,
    restPositions.shoulder_R,
    restPositions.thorax,
    hScale, 'gh');
  _wq.set(...clavR.worldQuaternion);
  writeDqToUniform(CLAVICLE_R_BONE_INDEX, _wq, clavR.worldPosition, clavR.restPosition, hScale, realArr, dualArr);

  // Progressive forearm pronation virtual bones: 19/20 elbow hinges (0% twist), 21/22 mid forearms (50% twist)
  const hingeL = computeForearmTwistState('L', pose, kinematics, 0, restPositions.elbow_L, restPositions.wrist_L);
  _wq.set(...hingeL.worldQuaternion);
  writeDqToUniform(ELBOW_HINGE_L_BONE_INDEX, _wq, hingeL.worldPosition, hingeL.restPosition, hScale, realArr, dualArr);

  const hingeR = computeForearmTwistState('R', pose, kinematics, 0, restPositions.elbow_R, restPositions.wrist_R);
  _wq.set(...hingeR.worldQuaternion);
  writeDqToUniform(ELBOW_HINGE_R_BONE_INDEX, _wq, hingeR.worldPosition, hingeR.restPosition, hScale, realArr, dualArr);

  const midL = computeForearmTwistState('L', pose, kinematics, 0.5, restPositions.elbow_L, restPositions.wrist_L);
  _wq.set(...midL.worldQuaternion);
  writeDqToUniform(FOREARM_MID_L_BONE_INDEX, _wq, midL.worldPosition, midL.restPosition, hScale, realArr, dualArr);

  const midR = computeForearmTwistState('R', pose, kinematics, 0.5, restPositions.elbow_R, restPositions.wrist_R);
  _wq.set(...midR.worldQuaternion);
  writeDqToUniform(FOREARM_MID_R_BONE_INDEX, _wq, midR.worldPosition, midR.restPosition, hScale, realArr, dualArr);
}

export function applyGpuDqsToMaterial(
  material: Material,
  uniforms: GpuDqsUniforms,
  cacheKeySuffix: string = 'dqs_v1'
): void {
  material.customProgramCacheKey = () => cacheKeySuffix;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBoneDqReal = uniforms.uBoneDqReal;
    shader.uniforms.uBoneDqDual = uniforms.uBoneDqDual;
    shader.uniforms.uHeightScale = uniforms.uHeightScale;
    shader.uniforms.uWristRestL = uniforms.uWristRestL;
    shader.uniforms.uWristRestR = uniforms.uWristRestR;
    shader.uniforms.uHandCurlL = uniforms.uHandCurlL;
    shader.uniforms.uHandCurlR = uniforms.uHandCurlR;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aBoneIndex;
attribute vec2 aBoneWeight;
attribute float aLbsBlend;
uniform vec4 uBoneDqReal[${MAX_DQS_BONES}];
uniform vec4 uBoneDqDual[${MAX_DQS_BONES}];
uniform float uHeightScale;
uniform vec3 uWristRestL;
uniform vec3 uWristRestR;
uniform vec4 uHandCurlL;
uniform vec4 uHandCurlR;

vec3 dqRotateVec(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

vec3 dqTransformPoint(vec4 r, vec4 d, vec3 p) {
  vec3 t = 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
  return dqRotateVec(r, p) + t;
}

void computeBlendedDq(vec2 idx, vec2 w, out vec4 outR, out vec4 outD) {
  int i0 = int(idx.x + 0.5);
  int i1 = int(idx.y + 0.5);
  vec4 r0 = uBoneDqReal[i0];
  vec4 d0 = uBoneDqDual[i0];
  vec4 r1 = uBoneDqReal[i1];
  vec4 d1 = uBoneDqDual[i1];
  if (dot(r0, r1) < 0.0) {
    r1 = -r1;
    d1 = -d1;
  }
  outR = r0 * w.x + r1 * w.y;
  outD = d0 * w.x + d1 * w.y;
  float len = length(outR);
  if (len > 1e-6) {
    outR /= len;
    outD /= len;
  }
}

void rotXAroundPivot(inout vec3 p, inout vec3 n, float pivotY, float pivotZ, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  float dy = p.y - pivotY;
  float dz = p.z - pivotZ;
  p.y = pivotY + c * dy - s * dz;
  p.z = pivotZ + s * dy + c * dz;
  float ny = c * n.y - s * n.z;
  float nz = s * n.y + c * n.z;
  n.y = ny;
  n.z = nz;
}

void applyHandMuscleCurl(vec2 idx, vec2 w, inout vec3 pos, inout vec3 norm) {
  int i0 = int(idx.x + 0.5);
  int i1 = int(idx.y + 0.5);
  float wL = (i0 == ${WRIST_L_BONE_INDEX} ? w.x : 0.0) + (i1 == ${WRIST_L_BONE_INDEX} ? w.y : 0.0);
  float wR = (i0 == ${WRIST_R_BONE_INDEX} ? w.x : 0.0) + (i1 == ${WRIST_R_BONE_INDEX} ? w.y : 0.0);
  if (wL > 0.15 && uHandCurlL.w > 0.5) {
    vec3 rel = pos - uWristRestL;
    float tDip = smoothstep(-0.130, -0.146, rel.y) * wL;
    float tPip = smoothstep(-0.100, -0.116, rel.y) * wL;
    float tMcp = smoothstep(-0.062, -0.078, rel.y) * wL;
    if (tDip > 0.001) rotXAroundPivot(rel, norm, -0.138, 0.008, uHandCurlL.z * tDip);
    if (tPip > 0.001) rotXAroundPivot(rel, norm, -0.108, 0.008, uHandCurlL.y * tPip);
    if (tMcp > 0.001) rotXAroundPivot(rel, norm, -0.070, 0.008, uHandCurlL.x * tMcp);
    pos = uWristRestL + rel;
  } else if (wR > 0.15 && uHandCurlR.w > 0.5) {
    vec3 rel = pos - uWristRestR;
    float tDip = smoothstep(-0.130, -0.146, rel.y) * wR;
    float tPip = smoothstep(-0.100, -0.116, rel.y) * wR;
    float tMcp = smoothstep(-0.062, -0.078, rel.y) * wR;
    if (tDip > 0.001) rotXAroundPivot(rel, norm, -0.138, 0.008, uHandCurlR.z * tDip);
    if (tPip > 0.001) rotXAroundPivot(rel, norm, -0.108, 0.008, uHandCurlR.y * tPip);
    if (tMcp > 0.001) rotXAroundPivot(rel, norm, -0.070, 0.008, uHandCurlR.x * tMcp);
    pos = uWristRestR + rel;
  }
}
`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
vec4 dqsReal;
vec4 dqsDual;
computeBlendedDq(aBoneIndex, aBoneWeight, dqsReal, dqsDual);
vec3 dqsRestPos = position;
applyHandMuscleCurl(aBoneIndex, aBoneWeight, dqsRestPos, objectNormal);
vec3 dqsNorm = dqRotateVec(dqsReal, objectNormal);
if (aLbsBlend > 0.001 && aBoneWeight.y > 0.0001 && aBoneWeight.x > 0.0001) {
  int i0n = int(aBoneIndex.x + 0.5);
  int i1n = int(aBoneIndex.y + 0.5);
  vec3 n0 = dqRotateVec(uBoneDqReal[i0n], objectNormal);
  vec3 n1 = dqRotateVec(uBoneDqReal[i1n], objectNormal);
  vec3 lbsNorm = normalize(n0 * aBoneWeight.x + n1 * aBoneWeight.y + vec3(1e-6));
  objectNormal = normalize(mix(dqsNorm, lbsNorm, aLbsBlend) + vec3(1e-6));
} else {
  objectNormal = dqsNorm;
}
`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec3 scaledRestPos = dqsRestPos * uHeightScale;
vec3 dqsPos = dqTransformPoint(dqsReal, dqsDual, scaledRestPos);
if (aLbsBlend > 0.001 && aBoneWeight.y > 0.0001 && aBoneWeight.x > 0.0001) {
  int i0p = int(aBoneIndex.x + 0.5);
  int i1p = int(aBoneIndex.y + 0.5);
  vec3 p0 = dqTransformPoint(uBoneDqReal[i0p], uBoneDqDual[i0p], scaledRestPos);
  vec3 p1 = dqTransformPoint(uBoneDqReal[i1p], uBoneDqDual[i1p], scaledRestPos);
  vec3 lbsPos = p0 * aBoneWeight.x + p1 * aBoneWeight.y;
  transformed = mix(dqsPos, lbsPos, aLbsBlend);
} else {
  transformed = dqsPos;
}
`
      );
  };
  material.needsUpdate = true;
}
