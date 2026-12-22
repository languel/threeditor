// ARDY Mini browser runtime, bundled from https://github.com/intsuc/ardy-mini (5e9ce2d), web/src/runtime.
// Copyright (c) 2026 intsuc. Apache-2.0; see LICENSE and NOTICE.
// Changed: ONNX Runtime and its WebAssembly files load from jsDelivr. See README.md.
// Includes @huggingface/tokenizers 0.1.3, Apache-2.0.
// src/ddim.ts
function ddimStepForIndex(timesteps, alphasCumprod, alphasCumprodPrevious, inferenceIndex) {
  if (!Number.isSafeInteger(inferenceIndex) || inferenceIndex < 0 || inferenceIndex >= timesteps.length) {
    throw new RangeError("DDIM inference index is out of range");
  }
  const timestep = timesteps[inferenceIndex];
  const alpha = alphasCumprod[timestep];
  const alphaPrevious = alphasCumprodPrevious[timestep];
  if (!Number.isFinite(alpha) || !Number.isFinite(alphaPrevious) || alpha <= 0 || alpha > 1 || alphaPrevious <= 0 || alphaPrevious > 1) {
    throw new RangeError(`Invalid DDIM alpha at timestep ${timestep}`);
  }
  return { timestep, alpha, alphaPrevious };
}
function applyDdimStepInPlace(sample, predictedX0, step, start = 0, end = sample.length) {
  if (sample.length !== predictedX0.length) {
    throw new RangeError("DDIM sample and prediction lengths differ");
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > sample.length) {
    throw new RangeError("Invalid DDIM update range");
  }
  const sqrtAlpha = Math.sqrt(step.alpha);
  const sqrtReciprocalMinusOne = Math.sqrt(1 / step.alpha - 1);
  const sqrtPrevious = Math.sqrt(step.alphaPrevious);
  const sqrtOneMinusPrevious = Math.sqrt(1 - step.alphaPrevious);
  for (let index = start; index < end; index += 1) {
    const predicted = predictedX0[index];
    const epsilon = sqrtReciprocalMinusOne === 0 ? 0 : (sample[index] / sqrtAlpha - predicted) / sqrtReciprocalMinusOne;
    sample[index] = Math.fround(
      predicted * sqrtPrevious + epsilon * sqrtOneMinusPrevious
    );
  }
}

// src/random.ts
var UINT32_RANGE = 4294967296;
function seedToUint32(seed) {
  if (typeof seed === "number") {
    return Math.trunc(seed) >>> 0;
  }
  const bytes = new TextEncoder().encode(seed);
  let hash = 2166136261;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
var PortableRandom = class {
  seed;
  #state;
  #spareNormal;
  constructor(seed) {
    this.seed = seedToUint32(seed);
    this.#state = this.seed;
  }
  snapshot() {
    return {
      seed: this.seed,
      state: this.#state,
      ...this.#spareNormal === void 0 ? {} : { spareNormal: this.#spareNormal }
    };
  }
  restore(snapshot) {
    if (snapshot.seed !== this.seed || !Number.isSafeInteger(snapshot.state) || snapshot.state < 0 || snapshot.state >= UINT32_RANGE || snapshot.spareNormal !== void 0 && !Number.isFinite(snapshot.spareNormal)) {
      throw new TypeError("Portable random snapshot is invalid");
    }
    this.#state = snapshot.state >>> 0;
    this.#spareNormal = snapshot.spareNormal;
  }
  nextUint32() {
    this.#state = this.#state + 1831565813 >>> 0;
    let value = this.#state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return (value ^ value >>> 14) >>> 0;
  }
  nextFloat() {
    return (this.nextUint32() + 1) / (UINT32_RANGE + 1);
  }
  nextNormal() {
    if (this.#spareNormal !== void 0) {
      const result = this.#spareNormal;
      this.#spareNormal = void 0;
      return result;
    }
    let x = 0;
    let y = 0;
    let radiusSquared = 0;
    do {
      x = 2 * this.nextFloat() - 1;
      y = 2 * this.nextFloat() - 1;
      radiusSquared = x * x + y * y;
    } while (radiusSquared <= Number.EPSILON || radiusSquared >= 1);
    const scale = Math.sqrt(-2 * Math.log(radiusSquared) / radiusSquared);
    this.#spareNormal = y * scale;
    return x * scale;
  }
  fillNormal(target, start = 0, end = target.length) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > target.length) {
      throw new RangeError("Invalid Gaussian fill range");
    }
    for (let index = start; index < end; index += 1) {
      target[index] = Math.fround(this.nextNormal());
    }
  }
};

// src/sessions.ts
import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.27.0/dist/ort.webgpu.bundle.min.mjs";

// src/manifest.ts
var MODEL_FILES_FORMAT = "ardy-browser-model-files";
var MODEL_FILES_SCHEMA_VERSION = 1;
var MODEL_MANIFEST_FILE = "model.json.gz";
var MIXED_PRECISION_FORMAT = "mixed-fp16";
var FP32_PRECISION_FORMAT = "fp32";
var MIXED_PRECISION_POLICY_VERSION = 3;
var MIXED_PRECISION_PUBLIC_IO_DTYPE = "float32";
var REQUIRED_WEBGPU_FEATURE = "shader-f16";
var GRAPH_PRECISION_CONTRACT = {
  text_encoder: {
    policy_id: "text-continuation-fp32-v3",
    conversion_mode: "fp32-identity"
  },
  denoiser: {
    policy_id: "denoiser-continuation-fp32-v3",
    conversion_mode: "fp32-identity"
  },
  decoder: {
    policy_id: "decoder-qk-norm-io-geometry-v3",
    conversion_mode: "mixed-fp16"
  }
};
var ManifestValidationError = class extends Error {
  constructor(message) {
    super(`Invalid ARDY browser model manifest: ${message}`);
    this.name = "ManifestValidationError";
  }
};
var SHA256_RE = /^[0-9a-f]{64}$/;
var SAFE_MODEL_PATH_SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
var EXPECTED_GRAPH_NAMES = [
  "text_encoder",
  "denoiser",
  "decoder"
];
var FRACTION_TOLERANCE = 1e-9;
function fail(message) {
  throw new ManifestValidationError(message);
}
function objectAt(value, path) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(`${path} must be an object`);
  }
  return value;
}
function stringAt(value, path) {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail(`${path} must be a non-empty string`);
  }
  return value;
}
function finiteAt(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(`${path} must be a finite number`);
  }
  return value;
}
function positiveAt(value, path) {
  const number = finiteAt(value, path);
  if (!(number > 0)) {
    fail(`${path} must be positive`);
  }
  return number;
}
function positiveIntegerAt(value, path) {
  const number = positiveAt(value, path);
  if (!Number.isSafeInteger(number)) {
    fail(`${path} must be a positive safe integer`);
  }
  return number;
}
function nonNegativeIntegerAt(value, path) {
  const number = finiteAt(value, path);
  if (!Number.isSafeInteger(number) || number < 0) {
    fail(`${path} must be a non-negative safe integer`);
  }
  return number;
}
function fractionAt(value, path) {
  const number = finiteAt(value, path);
  if (number < 0 || number > 1) {
    fail(`${path} must be between 0 and 1`);
  }
  return number;
}
function validateFraction(actual, numerator, denominator, path) {
  const expected = numerator / denominator;
  if (Math.abs(actual - expected) > FRACTION_TOLERANCE) {
    fail(`${path} does not match the declared byte reduction`);
  }
}
function validateRequiredWebGpuFeatures(value, path, expected) {
  if (!Array.isArray(value)) {
    fail(`${path} must be an array`);
  }
  const seen = /* @__PURE__ */ new Set();
  for (const [index, rawFeature] of value.entries()) {
    const feature = stringAt(rawFeature, `${path}[${index}]`);
    if (seen.has(feature)) {
      fail(`${path} must not contain duplicate feature ${JSON.stringify(feature)}`);
    }
    seen.add(feature);
    if (feature !== REQUIRED_WEBGPU_FEATURE) {
      fail(`${path} contains unknown WebGPU feature ${JSON.stringify(feature)}`);
    }
  }
  if (value.length !== expected.length || expected.some((feature, index) => value[index] !== feature)) {
    fail(`${path} must equal ${JSON.stringify(expected)}`);
  }
  return value;
}
function rejectLegacyFields(record, path, fields) {
  for (const field of fields) {
    if (Object.hasOwn(record, field)) {
      fail(`${path}.${field} is not supported by the current text-only contract`);
    }
  }
}
function numberArrayAt(value, path, length) {
  if (!Array.isArray(value) || value.length !== length) {
    fail(`${path} must contain exactly ${length} numbers`);
  }
  return value.map((item, index) => finiteAt(item, `${path}[${index}]`));
}
function integerArrayAt(value, path, length) {
  return numberArrayAt(value, path, length).map((item, index) => {
    if (!Number.isSafeInteger(item)) {
      fail(`${path}[${index}] must be a safe integer`);
    }
    return item;
  });
}
function normalizeModelPath(path) {
  const normalized = path.replaceAll("\\", "/").replace(/^\.\/+/, "");
  const segments = normalized.split("/");
  if (normalized.length === 0 || normalized.startsWith("/") || normalized.endsWith("/") || segments.some(
    (part) => part === "" || part === "." || part === ".." || !SAFE_MODEL_PATH_SEGMENT_RE.test(part)
  )) {
    fail(`unsafe relative asset path ${JSON.stringify(path)}`);
  }
  return normalized;
}
function validateNameMap(value, path, requiredKeys) {
  const record = objectAt(value, path);
  const actualKeys = Object.keys(record);
  if (actualKeys.length !== requiredKeys.length || requiredKeys.some((key) => !Object.hasOwn(record, key))) {
    fail(`${path} must contain exactly ${requiredKeys.join(", ")}`);
  }
  const names = requiredKeys.map(
    (key) => stringAt(record[key], `${path}.${key}`)
  );
  if (new Set(names).size !== names.length) {
    fail(`${path} must not map multiple semantic fields to the same ONNX name`);
  }
  return record;
}
function validateGraph(value, path, files, requiredInputs, requiredOutputs) {
  const graph = objectAt(value, path);
  const model = normalizeModelPath(stringAt(graph.model, `${path}.model`));
  if (!files.has(model)) {
    fail(`${path}.model references undeclared file ${JSON.stringify(model)}`);
  }
  const referencedFiles = /* @__PURE__ */ new Set([model]);
  validateNameMap(graph.inputs, `${path}.inputs`, requiredInputs);
  validateNameMap(graph.outputs, `${path}.outputs`, requiredOutputs);
  if (graph.external_data !== void 0) {
    if (!Array.isArray(graph.external_data)) {
      fail(`${path}.external_data must be an array`);
    }
    const embeddedPaths = /* @__PURE__ */ new Set();
    for (const [index, rawExternal] of graph.external_data.entries()) {
      const external = objectAt(rawExternal, `${path}.external_data[${index}]`);
      const embeddedPath = stringAt(
        external.path,
        `${path}.external_data[${index}].path`
      );
      if (embeddedPaths.has(embeddedPath)) {
        fail(`${path}.external_data contains duplicate ONNX path ${embeddedPath}`);
      }
      embeddedPaths.add(embeddedPath);
      const file = normalizeModelPath(
        stringAt(external.file, `${path}.external_data[${index}].file`)
      );
      if (!files.has(file)) {
        fail(`${path}.external_data references undeclared file ${JSON.stringify(file)}`);
      }
      referencedFiles.add(file);
    }
  }
  return referencedFiles;
}
function validateManifestFiles(value) {
  const files = objectAt(value, "files");
  const normalizedPaths = /* @__PURE__ */ new Set();
  const transportPaths = /* @__PURE__ */ new Set();
  if (Object.keys(files).length === 0) {
    fail("files must not be empty");
  }
  for (const [rawPath, rawDescription] of Object.entries(files)) {
    const path = normalizeModelPath(rawPath);
    if (path !== rawPath) {
      fail(`files key ${JSON.stringify(rawPath)} is not in canonical form`);
    }
    if (path === MODEL_MANIFEST_FILE) {
      fail(`${MODEL_MANIFEST_FILE} must not declare itself as a model file`);
    }
    if (normalizedPaths.has(path)) {
      fail(`files contains duplicate normalized path ${JSON.stringify(path)}`);
    }
    normalizedPaths.add(path);
    const description = objectAt(rawDescription, `files.${path}`);
    const sha256 = stringAt(description.sha256, `files.${path}.sha256`);
    if (!SHA256_RE.test(sha256)) {
      fail(`files.${path}.sha256 must be a lowercase SHA-256 hex digest`);
    }
    nonNegativeIntegerAt(description.size_bytes, `files.${path}.size_bytes`);
    if (description.media_type !== void 0) {
      stringAt(description.media_type, `files.${path}.media_type`);
    }
    const transport = objectAt(
      description.transport,
      `files.${path}.transport`
    );
    const transportPath = normalizeModelPath(
      stringAt(transport.path, `files.${path}.transport.path`)
    );
    if (transportPath !== transport.path) {
      fail(`files.${path}.transport.path is not in canonical form`);
    }
    if (transportPath === MODEL_MANIFEST_FILE) {
      fail(`files.${path}.transport.path must not be ${MODEL_MANIFEST_FILE}`);
    }
    if (transportPaths.has(transportPath)) {
      fail(
        `files contains duplicate transport path ${JSON.stringify(transportPath)}`
      );
    }
    transportPaths.add(transportPath);
    if (transport.compression !== "gzip") {
      fail(`files.${path}.transport.compression must be "gzip"`);
    }
    const transportSha256 = stringAt(
      transport.sha256,
      `files.${path}.transport.sha256`
    );
    if (!SHA256_RE.test(transportSha256)) {
      fail(
        `files.${path}.transport.sha256 must be a lowercase SHA-256 hex digest`
      );
    }
    positiveIntegerAt(
      transport.size_bytes,
      `files.${path}.transport.size_bytes`
    );
  }
  return normalizedPaths;
}
function validateSha256(value, path) {
  const sha256 = stringAt(value, path);
  if (!SHA256_RE.test(sha256)) {
    fail(`${path} must be a lowercase SHA-256 hex digest`);
  }
  return sha256;
}
function validateInitializerPrecisionStats(value, path) {
  const stats = objectAt(value, path);
  const countByDtype = objectAt(
    stats.count_by_dtype,
    `${path}.count_by_dtype`
  );
  const bytesByDtype = objectAt(
    stats.bytes_by_dtype,
    `${path}.bytes_by_dtype`
  );
  const countDtypes = Object.keys(countByDtype);
  const byteDtypes = Object.keys(bytesByDtype);
  if (countDtypes.length !== byteDtypes.length || countDtypes.some((dtype) => !Object.hasOwn(bytesByDtype, dtype))) {
    fail(`${path} dtype keys must match between count_by_dtype and bytes_by_dtype`);
  }
  let initializerCount = 0;
  let initializerBytes = 0;
  for (const dtype of countDtypes) {
    if (dtype.trim().length === 0) {
      fail(`${path}.count_by_dtype must not contain an empty dtype`);
    }
    initializerCount += positiveIntegerAt(
      countByDtype[dtype],
      `${path}.count_by_dtype.${dtype}`
    );
    initializerBytes += nonNegativeIntegerAt(
      bytesByDtype[dtype],
      `${path}.bytes_by_dtype.${dtype}`
    );
    if (!Number.isSafeInteger(initializerCount) || !Number.isSafeInteger(initializerBytes)) {
      fail(`${path} totals must be safe integers`);
    }
  }
  const totalCount = nonNegativeIntegerAt(
    stats.total_count,
    `${path}.total_count`
  );
  const totalBytes = nonNegativeIntegerAt(
    stats.total_bytes,
    `${path}.total_bytes`
  );
  if (initializerCount !== totalCount) {
    fail(`${path}.total_count must equal the sum of count_by_dtype`);
  }
  if (initializerBytes !== totalBytes) {
    fail(`${path}.total_bytes must equal the sum of bytes_by_dtype`);
  }
  return stats;
}
function rejectInitializerDtype(stats, dtype, path) {
  if ((stats.count_by_dtype[dtype] ?? 0) !== 0 || (stats.bytes_by_dtype[dtype] ?? 0) !== 0) {
    fail(`${path} must not contain ${dtype} initializers`);
  }
}
function initializerStatsEqual(left, right) {
  if (left.total_count !== right.total_count || left.total_bytes !== right.total_bytes) {
    return false;
  }
  for (const field of ["count_by_dtype", "bytes_by_dtype"]) {
    const leftEntries = Object.entries(left[field]).sort(
      ([a], [b]) => a.localeCompare(b)
    );
    const rightEntries = Object.entries(right[field]).sort(
      ([a], [b]) => a.localeCompare(b)
    );
    if (leftEntries.length !== rightEntries.length || leftEntries.some(
      ([dtype, amount], index) => dtype !== rightEntries[index]?.[0] || amount !== rightEntries[index]?.[1]
    )) {
      return false;
    }
  }
  return true;
}
function validateMixedPrecision(value, graphsValue, filesValue) {
  const precision = objectAt(value, "precision");
  if (precision.format !== MIXED_PRECISION_FORMAT) {
    fail(`precision.format must be ${JSON.stringify(MIXED_PRECISION_FORMAT)}`);
  }
  if (precision.policy_version !== MIXED_PRECISION_POLICY_VERSION) {
    fail(`precision.policy_version must be ${MIXED_PRECISION_POLICY_VERSION}`);
  }
  if (precision.public_io_dtype !== MIXED_PRECISION_PUBLIC_IO_DTYPE) {
    fail(
      `precision.public_io_dtype must be ${JSON.stringify(MIXED_PRECISION_PUBLIC_IO_DTYPE)}`
    );
  }
  validateRequiredWebGpuFeatures(
    precision.required_webgpu_features,
    "precision.required_webgpu_features",
    [REQUIRED_WEBGPU_FEATURE]
  );
  const toolchain = objectAt(precision.toolchain, "precision.toolchain");
  for (const name of ["torch", "onnx", "onnxruntime"]) {
    stringAt(toolchain[name], `precision.toolchain.${name}`);
  }
  const sourceBytes = positiveIntegerAt(
    precision.source_onnx_bytes,
    "precision.source_onnx_bytes"
  );
  const mixedBytes = positiveIntegerAt(
    precision.mixed_onnx_bytes,
    "precision.mixed_onnx_bytes"
  );
  const savedBytes = nonNegativeIntegerAt(
    precision.saved_onnx_bytes,
    "precision.saved_onnx_bytes"
  );
  if (sourceBytes - mixedBytes !== savedBytes) {
    fail(
      "precision.saved_onnx_bytes must equal source_onnx_bytes - mixed_onnx_bytes"
    );
  }
  const savedFraction = fractionAt(
    precision.saved_onnx_fraction,
    "precision.saved_onnx_fraction"
  );
  validateFraction(
    savedFraction,
    savedBytes,
    sourceBytes,
    "precision.saved_onnx_fraction"
  );
  const summaries = objectAt(precision.graphs, "precision.graphs");
  const actualGraphNames = Object.keys(summaries);
  if (actualGraphNames.length !== EXPECTED_GRAPH_NAMES.length || EXPECTED_GRAPH_NAMES.some((name) => !Object.hasOwn(summaries, name))) {
    fail(`precision.graphs must contain exactly ${EXPECTED_GRAPH_NAMES.join(", ")}`);
  }
  const graphs = objectAt(graphsValue, "graphs");
  const files = objectAt(filesValue, "files");
  let graphSourceBytes = 0;
  let graphMixedBytes = 0;
  let graphSavedBytes = 0;
  for (const graphName of EXPECTED_GRAPH_NAMES) {
    const path = `precision.graphs.${graphName}`;
    const summary = objectAt(summaries[graphName], path);
    if (summary.schema_version !== 1) {
      fail(`${path}.schema_version must be 1`);
    }
    if (summary.graph_name !== graphName) {
      fail(`${path}.graph_name must be ${JSON.stringify(graphName)}`);
    }
    const contract = GRAPH_PRECISION_CONTRACT[graphName];
    if (summary.policy_id !== contract.policy_id) {
      fail(`${path}.policy_id must be ${JSON.stringify(contract.policy_id)}`);
    }
    if (summary.conversion_mode !== contract.conversion_mode) {
      fail(
        `${path}.conversion_mode must be ${JSON.stringify(contract.conversion_mode)}`
      );
    }
    const sourceSha256 = validateSha256(
      summary.source_sha256,
      `${path}.source_sha256`
    );
    const outputSha256 = validateSha256(
      summary.output_sha256,
      `${path}.output_sha256`
    );
    const sourceInitializers = validateInitializerPrecisionStats(
      summary.source_initializers,
      `${path}.source_initializers`
    );
    const outputInitializers = validateInitializerPrecisionStats(
      summary.output_initializers,
      `${path}.output_initializers`
    );
    rejectInitializerDtype(
      sourceInitializers,
      "float16",
      `${path}.source_initializers`
    );
    rejectInitializerDtype(
      sourceInitializers,
      "bfloat16",
      `${path}.source_initializers`
    );
    rejectInitializerDtype(
      outputInitializers,
      "bfloat16",
      `${path}.output_initializers`
    );
    const sourceSize = positiveIntegerAt(
      summary.source_size_bytes,
      `${path}.source_size_bytes`
    );
    const outputSize = positiveIntegerAt(
      summary.output_size_bytes,
      `${path}.output_size_bytes`
    );
    const reductionSize = nonNegativeIntegerAt(
      summary.size_reduction_bytes,
      `${path}.size_reduction_bytes`
    );
    if (sourceSize - outputSize !== reductionSize) {
      fail(
        `${path}.size_reduction_bytes must equal source_size_bytes - output_size_bytes`
      );
    }
    const reductionFraction = fractionAt(
      summary.size_reduction_fraction,
      `${path}.size_reduction_fraction`
    );
    validateFraction(
      reductionFraction,
      reductionSize,
      sourceSize,
      `${path}.size_reduction_fraction`
    );
    if (contract.conversion_mode === "fp32-identity") {
      if (sourceSize !== outputSize || reductionSize !== 0 || reductionFraction !== 0) {
        fail(`${path} fp32-identity conversion must have zero byte reduction`);
      }
      if (sourceSha256 !== outputSha256) {
        fail(`${path} fp32-identity source_sha256 must equal output_sha256`);
      }
      rejectInitializerDtype(
        outputInitializers,
        "float16",
        `${path}.output_initializers`
      );
      if (!initializerStatsEqual(sourceInitializers, outputInitializers)) {
        fail(
          `${path} fp32-identity source and output initializer statistics must match`
        );
      }
    } else {
      if (reductionSize === 0) {
        fail(`${path} mixed-fp16 conversion must reduce the ONNX byte size`);
      }
      if ((outputInitializers.count_by_dtype.float16 ?? 0) === 0) {
        fail(`${path}.output_initializers must contain float16 initializers`);
      }
    }
    const graph = objectAt(graphs[graphName], `graphs.${graphName}`);
    const modelPath = normalizeModelPath(
      stringAt(graph.model, `graphs.${graphName}.model`)
    );
    const file = objectAt(files[modelPath], `files.${modelPath}`);
    const declaredSize = nonNegativeIntegerAt(
      file.size_bytes,
      `files.${modelPath}.size_bytes`
    );
    if (outputSize !== declaredSize) {
      fail(`${path}.output_size_bytes must match files.${modelPath}.size_bytes`);
    }
    const declaredSha256 = validateSha256(
      file.sha256,
      `files.${modelPath}.sha256`
    );
    if (outputSha256 !== declaredSha256) {
      fail(`${path}.output_sha256 must match files.${modelPath}.sha256`);
    }
    graphSourceBytes += sourceSize;
    graphMixedBytes += outputSize;
    graphSavedBytes += reductionSize;
    if (!Number.isSafeInteger(graphSourceBytes) || !Number.isSafeInteger(graphMixedBytes) || !Number.isSafeInteger(graphSavedBytes)) {
      fail("precision graph byte totals must be safe integers");
    }
  }
  if (graphSourceBytes !== sourceBytes) {
    fail("precision.source_onnx_bytes must equal the precision graph source total");
  }
  if (graphMixedBytes !== mixedBytes) {
    fail("precision.mixed_onnx_bytes must equal the precision graph output total");
  }
  if (graphSavedBytes !== savedBytes) {
    fail("precision.saved_onnx_bytes must equal the precision graph reduction total");
  }
  return precision;
}
function validateFp32Precision(value, graphsValue, filesValue) {
  const precision = objectAt(value, "precision");
  if (precision.format !== FP32_PRECISION_FORMAT) {
    fail(`precision.format must be ${JSON.stringify(FP32_PRECISION_FORMAT)}`);
  }
  if (precision.public_io_dtype !== MIXED_PRECISION_PUBLIC_IO_DTYPE) {
    fail(
      `precision.public_io_dtype must be ${JSON.stringify(MIXED_PRECISION_PUBLIC_IO_DTYPE)}`
    );
  }
  validateRequiredWebGpuFeatures(
    precision.required_webgpu_features,
    "precision.required_webgpu_features",
    []
  );
  const toolchain = objectAt(precision.toolchain, "precision.toolchain");
  for (const name of ["torch", "onnx", "onnxruntime"]) {
    stringAt(toolchain[name], `precision.toolchain.${name}`);
  }
  const declaredTotal = positiveIntegerAt(
    precision.onnx_bytes,
    "precision.onnx_bytes"
  );
  const summaries = objectAt(precision.graphs, "precision.graphs");
  const actualGraphNames = Object.keys(summaries);
  if (actualGraphNames.length !== EXPECTED_GRAPH_NAMES.length || EXPECTED_GRAPH_NAMES.some((name) => !Object.hasOwn(summaries, name))) {
    fail(`precision.graphs must contain exactly ${EXPECTED_GRAPH_NAMES.join(", ")}`);
  }
  const graphs = objectAt(graphsValue, "graphs");
  const files = objectAt(filesValue, "files");
  let graphTotal = 0;
  for (const graphName of EXPECTED_GRAPH_NAMES) {
    const path = `precision.graphs.${graphName}`;
    const summary = objectAt(summaries[graphName], path);
    const modelPath = normalizeModelPath(
      stringAt(summary.model, `${path}.model`)
    );
    const graph = objectAt(graphs[graphName], `graphs.${graphName}`);
    const declaredGraphPath = normalizeModelPath(
      stringAt(graph.model, `graphs.${graphName}.model`)
    );
    if (modelPath !== declaredGraphPath) {
      fail(`${path}.model must match graphs.${graphName}.model`);
    }
    const file = objectAt(files[modelPath], `files.${modelPath}`);
    const sizeBytes = positiveIntegerAt(summary.size_bytes, `${path}.size_bytes`);
    if (sizeBytes !== nonNegativeIntegerAt(file.size_bytes, `files.${modelPath}.size_bytes`)) {
      fail(`${path}.size_bytes must match files.${modelPath}.size_bytes`);
    }
    const sha256 = validateSha256(summary.sha256, `${path}.sha256`);
    if (sha256 !== validateSha256(file.sha256, `files.${modelPath}.sha256`)) {
      fail(`${path}.sha256 must match files.${modelPath}.sha256`);
    }
    graphTotal += sizeBytes;
    if (!Number.isSafeInteger(graphTotal)) {
      fail("precision graph byte total must be a safe integer");
    }
  }
  if (graphTotal !== declaredTotal) {
    fail("precision.onnx_bytes must equal the precision graph total");
  }
  return precision;
}
function validatePrecision(value, graphsValue, filesValue) {
  const precision = objectAt(value, "precision");
  if (precision.format === MIXED_PRECISION_FORMAT) {
    return validateMixedPrecision(value, graphsValue, filesValue);
  }
  if (precision.format === FP32_PRECISION_FORMAT) {
    return validateFp32Precision(value, graphsValue, filesValue);
  }
  fail(
    `precision.format must be ${JSON.stringify(MIXED_PRECISION_FORMAT)} or ${JSON.stringify(FP32_PRECISION_FORMAT)}`
  );
}
function validateDimensions(value) {
  const dimensions = objectAt(value, "dimensions");
  rejectLegacyFields(dimensions, "dimensions", [
    "constraint_max_tokens",
    "constraint_max_frames"
  ]);
  const result = {};
  for (const key of [
    "fps",
    "num_frames_per_token",
    "max_tokens",
    "max_frames",
    "generation_tokens",
    "generation_frames",
    "history_tokens",
    "history_frames",
    "root_features_per_frame",
    "nframe_root_dim",
    "latent_dim",
    "hybrid_dim",
    "motion_dim",
    "body_dim",
    "text_condition_dim",
    "num_joints"
  ]) {
    result[key] = positiveIntegerAt(dimensions[key], `dimensions.${key}`);
  }
  if (result.max_frames !== result.max_tokens * result.num_frames_per_token) {
    fail("dimensions.max_frames must equal max_tokens * num_frames_per_token");
  }
  if (result.generation_frames !== result.generation_tokens * result.num_frames_per_token) {
    fail(
      "dimensions.generation_frames must equal generation_tokens * num_frames_per_token"
    );
  }
  if (result.history_frames !== result.history_tokens * result.num_frames_per_token) {
    fail("dimensions.history_frames must equal history_tokens * num_frames_per_token");
  }
  if (result.history_tokens + result.generation_tokens > result.max_tokens) {
    fail("history_tokens + generation_tokens exceeds max_tokens");
  }
  if (result.nframe_root_dim !== result.root_features_per_frame * result.num_frames_per_token) {
    fail(
      "dimensions.nframe_root_dim must equal root_features_per_frame * num_frames_per_token"
    );
  }
  if (result.hybrid_dim !== result.nframe_root_dim + result.latent_dim) {
    fail("dimensions.hybrid_dim must equal nframe_root_dim + latent_dim");
  }
  const core40Contract = {
    fps: 20,
    num_frames_per_token: 4,
    max_tokens: 20,
    max_frames: 80,
    generation_tokens: 10,
    generation_frames: 40,
    history_tokens: 10,
    history_frames: 40,
    root_features_per_frame: 5,
    nframe_root_dim: 20,
    latent_dim: 128,
    hybrid_dim: 148,
    motion_dim: 330,
    body_dim: 325,
    text_condition_dim: 2048,
    num_joints: 27
  };
  for (const key of Object.keys(core40Contract)) {
    if (result[key] !== core40Contract[key]) {
      fail(
        `dimensions.${key} must be ${core40Contract[key]} for the browser Core40 runtime`
      );
    }
  }
  return result;
}
function validateDiffusion(value, steps) {
  const diffusion = objectAt(value, "diffusion");
  const timesteps = integerArrayAt(diffusion.timesteps, "diffusion.timesteps", steps);
  const alphas = numberArrayAt(
    diffusion.alphas_cumprod,
    "diffusion.alphas_cumprod",
    steps
  );
  const previous = numberArrayAt(
    diffusion.alphas_cumprod_prev,
    "diffusion.alphas_cumprod_prev",
    steps
  );
  const seenTimesteps = /* @__PURE__ */ new Set();
  for (let index = 0; index < steps; index += 1) {
    const timestep = timesteps[index];
    if (timestep < 0 || timestep >= steps || seenTimesteps.has(timestep)) {
      fail(`diffusion.timesteps must be a permutation of 0 through ${steps - 1}`);
    }
    seenTimesteps.add(timestep);
    if (index > 0 && timestep >= timesteps[index - 1]) {
      fail("diffusion.timesteps must be in strictly decreasing inference order");
    }
    if (!(alphas[index] > 0 && alphas[index] <= 1)) {
      fail(`diffusion.alphas_cumprod[${index}] must be in (0, 1]`);
    }
    if (index > 0 && alphas[index] > alphas[index - 1]) {
      fail("diffusion.alphas_cumprod must be monotonically non-increasing");
    }
    if (!(previous[index] > 0 && previous[index] <= 1)) {
      fail(`diffusion.alphas_cumprod_prev[${index}] must be in (0, 1]`);
    }
    const expected = index === 0 ? 1 : alphas[index - 1];
    if (Math.abs(previous[index] - expected) > 1e-6) {
      fail(`diffusion.alphas_cumprod_prev[${index}] does not match the prior alpha`);
    }
  }
}
function validateModelManifest(value) {
  const manifest = objectAt(value, "manifest");
  if (manifest.format !== MODEL_FILES_FORMAT) {
    fail(`format must be ${JSON.stringify(MODEL_FILES_FORMAT)}`);
  }
  if (manifest.schema_version !== MODEL_FILES_SCHEMA_VERSION) {
    fail(`schema_version must be ${MODEL_FILES_SCHEMA_VERSION}`);
  }
  const model = objectAt(manifest.model, "model");
  stringAt(model.id, "model.id");
  stringAt(model.variant, "model.variant");
  stringAt(model.revision, "model.revision");
  const files = validateManifestFiles(manifest.files);
  const tokenizer = objectAt(manifest.tokenizer, "tokenizer");
  const tokenizerDirectory = normalizeModelPath(
    stringAt(tokenizer.directory, "tokenizer.directory")
  );
  positiveIntegerAt(tokenizer.max_length, "tokenizer.max_length");
  if (tokenizer.model_id !== void 0) {
    stringAt(tokenizer.model_id, "tokenizer.model_id");
  }
  for (const requiredName of ["tokenizer.json", "tokenizer_config.json"]) {
    const requiredPath = `${tokenizerDirectory}/${requiredName}`;
    if (!files.has(requiredPath)) {
      fail(`tokenizer requires declared file ${JSON.stringify(requiredPath)}`);
    }
  }
  const graphs = objectAt(manifest.graphs, "graphs");
  const actualGraphNames = Object.keys(graphs);
  if (actualGraphNames.length !== EXPECTED_GRAPH_NAMES.length || EXPECTED_GRAPH_NAMES.some((name) => !Object.hasOwn(graphs, name))) {
    fail(
      `graphs must contain exactly ${EXPECTED_GRAPH_NAMES.join(", ")}`
    );
  }
  const referencedFiles = /* @__PURE__ */ new Set([
    `${tokenizerDirectory}/tokenizer.json`,
    `${tokenizerDirectory}/tokenizer_config.json`
  ]);
  const collectGraphFiles = (graphFiles) => {
    for (const file of graphFiles) referencedFiles.add(file);
  };
  collectGraphFiles(validateGraph(
    graphs.text_encoder,
    "graphs.text_encoder",
    files,
    ["inputIds", "attentionMask", "tokenTypeIds"],
    ["textConditions"]
  ));
  collectGraphFiles(validateGraph(
    graphs.denoiser,
    "graphs.denoiser",
    files,
    [
      "cfgWeight",
      "x",
      "historyLength",
      "generationLength",
      "historyMask",
      "generationMask",
      "historyTokenMask",
      "generationTokenMask",
      "textConditions",
      "timestep",
      "firstHeadingAngle"
    ],
    ["predX0"]
  ));
  collectGraphFiles(validateGraph(
    graphs.decoder,
    "graphs.decoder",
    files,
    ["hybridTokens", "motionPadMask", "globalTranslation"],
    [
      "normalizedMotion",
      "posedJoints",
      "localRotations",
      "globalRotations",
      "rootPositions",
      "footContacts",
      "globalRootHeading"
    ]
  ));
  for (const file of files) {
    if (!referencedFiles.has(file)) {
      fail(`files contains unreferenced asset ${JSON.stringify(file)}`);
    }
  }
  const precision = validatePrecision(
    manifest.precision,
    manifest.graphs,
    manifest.files
  );
  const dimensions = validateDimensions(manifest.dimensions);
  const generation = objectAt(manifest.generation, "generation");
  rejectLegacyFields(generation, "generation", [
    "default_text_cfg_weight",
    "default_constraint_cfg_weight"
  ]);
  const minFrames = positiveIntegerAt(generation.min_frames, "generation.min_frames");
  const maxFrames = positiveIntegerAt(generation.max_frames, "generation.max_frames");
  if (minFrames !== dimensions.generation_frames) {
    fail("generation.min_frames must equal one generation window");
  }
  if (maxFrames !== 10 * dimensions.fps) {
    fail("generation.max_frames must equal the browser 10-second limit");
  }
  positiveAt(generation.default_cfg_weight, "generation.default_cfg_weight");
  if (generation.window_policy !== void 0) {
    stringAt(generation.window_policy, "generation.window_policy");
  }
  const denoisingSteps = positiveIntegerAt(
    generation.denoising_steps,
    "generation.denoising_steps"
  );
  if (denoisingSteps !== 10) {
    fail("generation.denoising_steps must be 10 for the browser Core40 runtime");
  }
  validateDiffusion(manifest.diffusion, denoisingSteps);
  const recenter = objectAt(manifest.recenter, "recenter");
  const rootSize = dimensions.root_features_per_frame;
  const rootMean = numberArrayAt(recenter.root_mean, "recenter.root_mean", rootSize);
  const rootStd = numberArrayAt(recenter.root_std, "recenter.root_std", rootSize);
  rootStd.forEach((std, index) => {
    if (!(std > 0)) {
      fail(`recenter.root_std[${index}] must be positive`);
    }
  });
  const positions = integerArrayAt(
    recenter.position_indices,
    "recenter.position_indices",
    3
  );
  const headings = integerArrayAt(
    recenter.heading_indices,
    "recenter.heading_indices",
    2
  );
  if ((/* @__PURE__ */ new Set([...positions, ...headings])).size !== 5 || [...positions, ...headings].some((index) => index < 0 || index >= rootSize)) {
    fail("recenter position/heading indices must be distinct valid root feature indices");
  }
  if (rootMean.length !== rootSize) {
    fail("recenter root statistics are inconsistent");
  }
  const quantization = objectAt(manifest.latent_quantization, "latent_quantization");
  const latentSize = dimensions.latent_dim;
  const levels = integerArrayAt(
    quantization.levels,
    "latent_quantization.levels",
    latentSize
  );
  levels.forEach((level, index) => {
    if (level < 2) {
      fail(`latent_quantization.levels[${index}] must be at least 2`);
    }
  });
  numberArrayAt(quantization.mean, "latent_quantization.mean", latentSize);
  const latentStd = numberArrayAt(
    quantization.std,
    "latent_quantization.std",
    latentSize
  );
  latentStd.forEach((std, index) => {
    if (!(std > 0)) {
      fail(`latent_quantization.std[${index}] must be positive`);
    }
  });
  const validateLicenseNotices = (value2, path) => {
    if (!Array.isArray(value2)) {
      fail(`${path} must be an array`);
    }
    value2.forEach((rawNotice, index) => {
      const notice = objectAt(rawNotice, `${path}[${index}]`);
      stringAt(notice.component, `${path}[${index}].component`);
      stringAt(notice.license, `${path}[${index}].license`);
      stringAt(notice.notice, `${path}[${index}].notice`);
    });
  };
  if (manifest.notices !== void 0) {
    if (!Array.isArray(manifest.notices)) {
      fail("notices must be an array");
    }
    manifest.notices.forEach((rawNotice, index) => {
      if (typeof rawNotice === "string") {
        stringAt(rawNotice, `notices[${index}]`);
        return;
      }
      const notice = objectAt(rawNotice, `notices[${index}]`);
      stringAt(notice.component, `notices[${index}].component`);
      stringAt(notice.license, `notices[${index}].license`);
      stringAt(notice.notice, `notices[${index}].notice`);
    });
  }
  if (manifest.license_notices !== void 0) {
    validateLicenseNotices(manifest.license_notices, "license_notices");
  }
  if (manifest.skeleton !== void 0) {
    const skeleton = objectAt(manifest.skeleton, "skeleton");
    stringAt(skeleton.name, "skeleton.name");
    const rootIndex = nonNegativeIntegerAt(
      skeleton.root_index,
      "skeleton.root_index"
    );
    const parents = integerArrayAt(
      skeleton.parents,
      "skeleton.parents",
      dimensions.num_joints
    );
    if (rootIndex >= dimensions.num_joints || parents[rootIndex] !== -1 || parents.filter((parent) => parent === -1).length !== 1) {
      fail("skeleton must contain one valid root");
    }
    parents.forEach((parent, index) => {
      if (index !== rootIndex && (parent < 0 || parent >= index)) {
        fail(`skeleton.parents[${index}] must reference an earlier joint`);
      }
    });
    if (!Array.isArray(skeleton.joint_names) || skeleton.joint_names.length !== dimensions.num_joints) {
      fail(`skeleton.joint_names must contain ${dimensions.num_joints} names`);
    }
    skeleton.joint_names.forEach(
      (name, index) => stringAt(name, `skeleton.joint_names[${index}]`)
    );
    if (!Array.isArray(skeleton.neutral_joints) || skeleton.neutral_joints.length !== dimensions.num_joints) {
      fail(
        `skeleton.neutral_joints must contain ${dimensions.num_joints} joints`
      );
    }
    skeleton.neutral_joints.forEach(
      (joint, index) => numberArrayAt(joint, `skeleton.neutral_joints[${index}]`, 3)
    );
  }
  if (manifest.stats !== void 0) {
    const stats = objectAt(manifest.stats, "stats");
    for (const key of [
      "motion",
      "global_root",
      "local_root",
      "body",
      "post_quantization"
    ]) {
      const payload = objectAt(stats[key], `stats.${key}`);
      if (!Array.isArray(payload.mean) || !Array.isArray(payload.std) || !Array.isArray(payload.normalization_denominator) || payload.mean.length === 0 || payload.mean.length !== payload.std.length || payload.mean.length !== payload.normalization_denominator.length) {
        fail(`stats.${key} arrays must have the same non-zero length`);
      }
      numberArrayAt(payload.mean, `stats.${key}.mean`, payload.mean.length);
      numberArrayAt(payload.std, `stats.${key}.std`, payload.mean.length);
      const denominators = numberArrayAt(
        payload.normalization_denominator,
        `stats.${key}.normalization_denominator`,
        payload.mean.length
      );
      if (denominators.some((value2) => !(value2 > 0))) {
        fail(`stats.${key}.normalization_denominator must be positive`);
      }
    }
  }
  if (manifest.motion_layout !== void 0) {
    const layout = objectAt(manifest.motion_layout, "motion_layout");
    for (const [name, value2] of Object.entries(layout)) {
      const [start, stop] = integerArrayAt(
        value2,
        `motion_layout.${name}`,
        2
      );
      if (start < 0 || stop <= start || stop > dimensions.motion_dim) {
        fail(`motion_layout.${name} must be a valid motion feature slice`);
      }
    }
  }
  const runtime = objectAt(manifest.runtime, "runtime");
  rejectLegacyFields(runtime, "runtime", [
    "constraints_supported",
    "separated_cfg",
    "future_constraints_supported"
  ]);
  if (runtime.onnx_opset !== void 0) {
    positiveIntegerAt(runtime.onnx_opset, "runtime.onnx_opset");
  }
  if (runtime.contract_revision !== 3) {
    fail("runtime.contract_revision must be 3");
  }
  if (runtime.text_only !== true) {
    fail("runtime.text_only must be true");
  }
  validateRequiredWebGpuFeatures(
    runtime.required_webgpu_features,
    "runtime.required_webgpu_features",
    precision.required_webgpu_features
  );
  for (const key of [
    "detailed_motion_outputs",
    "motion_correction_included",
    "global_translation_y_must_be_zero"
  ]) {
    if (runtime[key] !== void 0 && typeof runtime[key] !== "boolean") {
      fail(`runtime.${key} must be a boolean`);
    }
  }
  if (runtime.batch_size !== void 0) {
    positiveIntegerAt(runtime.batch_size, "runtime.batch_size");
  }
  if (manifest.capabilities !== void 0) {
    const capabilities = objectAt(manifest.capabilities, "capabilities");
    rejectLegacyFields(capabilities, "capabilities", [
      "kinematic_constraints",
      "future_constraints",
      "separated_classifier_free_guidance"
    ]);
    for (const [key, enabled] of Object.entries(capabilities)) {
      if (typeof enabled !== "boolean") {
        fail(`capabilities.${key} must be a boolean`);
      }
    }
  }
  return manifest;
}

// src/sessions.ts
var webGpuAdapter;
function configureOrtAdapter(adapter) {
  if (ort.env.webgpu.adapter !== adapter) {
    ort.env.webgpu.adapter = adapter;
  }
}
async function resolveWebGpuAdapter() {
  let adapter = webGpuAdapter;
  if (adapter !== void 0) {
    return adapter;
  }
  if (globalThis.isSecureContext === false) {
    throw new Error(
      "WebGPU requires HTTPS or localhost. Open this demo in a secure context and try again."
    );
  }
  const navigatorWithGpu = globalThis.navigator;
  if (!navigatorWithGpu?.gpu) {
    throw new Error(
      "WebGPU is required. Use a WebGPU-capable browser and device."
    );
  }
  let requestedAdapter;
  try {
    requestedAdapter = await navigatorWithGpu.gpu.requestAdapter();
  } catch (error) {
    throw new Error("WebGPU adapter initialization failed.", { cause: error });
  }
  if (requestedAdapter === null) {
    throw new Error(
      "WebGPU is required, but no compatible GPU adapter is available."
    );
  }
  adapter = requestedAdapter;
  webGpuAdapter = adapter;
  return adapter;
}
async function getWebGpuCapabilities() {
  const adapter = await resolveWebGpuAdapter();
  return {
    shaderF16: adapter.features.has(REQUIRED_WEBGPU_FEATURE)
  };
}
async function assertWebGpuAvailable(requiredFeatures = []) {
  const adapter = await resolveWebGpuAdapter();
  for (const feature of requiredFeatures) {
    if (!adapter.features.has(feature)) {
      throw new Error(
        `The selected model requires the WebGPU feature ${feature}, but the selected GPU adapter does not provide it.`
      );
    }
  }
  configureOrtAdapter(adapter);
}
function runtimeAssetBaseUrl() {
  return "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.27.0/dist/";
}
function configureOrt() {
  ort.env.logLevel = "error";
  ort.env.wasm.proxy = false;
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? 0 : 1;
  ort.env.wasm.wasmPaths = runtimeAssetBaseUrl();
}
async function createSession(assets, graph) {
  try {
    const [model, externalData] = await Promise.all([
      assets.read(graph.model),
      Promise.all(
        (graph.external_data ?? []).map(async (spec) => ({
          path: spec.path,
          data: await assets.read(spec.file)
        }))
      )
    ]);
    return await ort.InferenceSession.create(model, {
      executionProviders: ["webgpu"],
      logSeverityLevel: 3,
      ...externalData.length === 0 ? {} : { externalData }
    });
  } finally {
    assets.release(graph.model);
    for (const external of graph.external_data ?? []) {
      assets.release(external.file);
    }
  }
}
async function releaseSessions(sessions) {
  await Promise.allSettled(sessions.map((session) => session.release()));
}
async function createAll(assets, graphs, onProgress) {
  const created = [];
  const total = 3;
  try {
    const decoder = await createSession(assets, graphs.decoder);
    created.push(decoder);
    onProgress?.(1, total, "decoder.onnx");
    const textEncoder = await createSession(assets, graphs.text_encoder);
    created.push(textEncoder);
    onProgress?.(2, total, "text_encoder.onnx");
    const denoiser = await createSession(assets, graphs.denoiser);
    created.push(denoiser);
    onProgress?.(total, total, "denoiser.onnx");
    return {
      textEncoder,
      denoiser,
      decoder
    };
  } catch (error) {
    await releaseSessions(created);
    throw error;
  }
}
async function createRuntimeSessions(assets, onProgress) {
  await assertWebGpuAvailable(
    assets.manifest.runtime.required_webgpu_features
  );
  configureOrt();
  return createAll(assets, assets.manifest.graphs, onProgress);
}
async function disposeRuntimeSessions(sessions) {
  await releaseSessions([
    sessions.textEncoder,
    sessions.denoiser,
    sessions.decoder
  ]);
}

// node_modules/@huggingface/tokenizers/dist/tokenizers.mjs
var DictionarySplitter = class {
  /**
   * @param dictionary The dictionary of words to use for splitting.
   */
  constructor(dictionary) {
    this.trie = this._build_trie(dictionary);
  }
  /**
   * Builds a trie from the given dictionary.
   * @param dictionary The dictionary of words to build the trie from.
   * @returns The root node of the trie.
   * @private
   */
  _build_trie(dictionary) {
    const trie = /* @__PURE__ */ Object.create(null);
    for (const word of dictionary) {
      let node = trie;
      for (let i = 0; i < word.length; ++i) {
        const char = word[i];
        node = node[char] ??= /* @__PURE__ */ Object.create(null);
      }
      node.end = word;
    }
    return trie;
  }
  /**
   * Splits the input text into tokens based on the dictionary.
   * @param text The input text to split.
   * @returns An array of tokens.
   */
  split(text) {
    const result = [];
    const n = text.length;
    let start = 0;
    let i = 0;
    while (i < n) {
      let node = this.trie;
      let match = null;
      let j = i;
      while (j < n && (node = node[text[j]])) {
        if (node.end) {
          match = node.end;
        }
        ++j;
      }
      if (match) {
        if (i > start) {
          result.push(text.slice(start, i));
        }
        result.push(match);
        i += match.length;
        start = i;
      } else {
        ++i;
      }
    }
    if (start < n) {
      result.push(text.slice(start));
    }
    return result;
  }
};
var DictionarySplitter_default = DictionarySplitter;
var AddedToken = class {
  /**
   * Creates a new instance of AddedToken.
   * @param config Added token configuration object.
   */
  constructor(config) {
    this.content = config.content;
    this.id = config.id;
    this.single_word = config.single_word ?? false;
    this.lstrip = config.lstrip ?? false;
    this.rstrip = config.rstrip ?? false;
    this.special = config.special ?? false;
    this.normalized = config.normalized ?? !this.special;
  }
};
var AddedToken_default = AddedToken;
var BYTES_TO_UNICODE = (() => {
  const bs = [
    ...Array.from(
      { length: "~".charCodeAt(0) - "!".charCodeAt(0) + 1 },
      (_, i) => i + "!".charCodeAt(0)
    ),
    ...Array.from(
      { length: "\xAC".charCodeAt(0) - "\xA1".charCodeAt(0) + 1 },
      (_, i) => i + "\xA1".charCodeAt(0)
    ),
    ...Array.from(
      { length: "\xFF".charCodeAt(0) - "\xAE".charCodeAt(0) + 1 },
      (_, i) => i + "\xAE".charCodeAt(0)
    )
  ];
  const cs = bs.slice();
  let n = 0;
  for (let b = 0; b < 256; ++b) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n);
      n += 1;
    }
  }
  const ccs = cs.map((n2) => String.fromCharCode(n2));
  return Object.fromEntries(bs.map((b, i) => [b, ccs[i]]));
})();
var reverse_dictionary = (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => [value, key]));
var UNICODE_TO_BYTES = reverse_dictionary(BYTES_TO_UNICODE);
var BLOOM_SPLIT_CHARS = ".,!?\u2026\u3002\uFF0C\u3001\u0964\u06D4\u060C";
var PROBLEMATIC_REGEX_MAP = /* @__PURE__ */ new Map([
  // These uses the case insensitive group modifier, which is not supported in JavaScript.
  // When parsing the regex, an "Invalid group" error is thrown.
  [
    "(?i:'s|'t|'re|'ve|'m|'ll|'d)",
    "(?:'([sS]|[tT]|[rR][eE]|[vV][eE]|[mM]|[lL][lL]|[dD]))"
  ],
  [
    "(?i:[sdmt]|ll|ve|re)",
    "(?:[sS]|[dD]|[mM]|[tT]|[lL][lL]|[vV][eE]|[rR][eE])"
  ],
  // JS doesn't support possessive quantifiers (these are used in recent OpenAI tokenizers).
  ["[^\\r\\n\\p{L}\\p{N}]?+", "[^\\r\\n\\p{L}\\p{N}]?"],
  ["[^\\s\\p{L}\\p{N}]++", "[^\\s\\p{L}\\p{N}]+"],
  // JS doesn't support atomic groups (these are used in AFMoE tokenizers).
  ["(?>\\p{Nd}{510})", "(?:\\p{Nd}{510})"],
  // JS doesn't support stacking quantifiers.
  // Uncaught SyntaxError: Invalid regular expression: /\p{Nd}{3}+/u: Nothing to repeat
  ["\\p{Nd}{3}+", "(?:\\p{Nd}{3})+"],
  // \G is an invalid escape in JS, and in most cases is just used as an optimization.
  // So, we can safely remove it.
  ["\\G", ""],
  // Used to override the default (invalid) regex of the bloom pretokenizer.
  // For more information, see https://github.com/huggingface/transformers.js/issues/94
  [` ?[^(\\s|[${BLOOM_SPLIT_CHARS}])]+`, ` ?[^\\s${BLOOM_SPLIT_CHARS}]+`]
]);
var PUNCTUATION_REGEX = "\\p{P}\\u0021-\\u002F\\u003A-\\u0040\\u005B-\\u0060\\u007B-\\u007E";
var clean_up_tokenization = (text) => text.replace(/ \./g, ".").replace(/ \?/g, "?").replace(/ \!/g, "!").replace(/ ,/g, ",").replace(/ \' /g, "'").replace(/ n't/g, "n't").replace(/ 'm/g, "'m").replace(/ 's/g, "'s").replace(/ 've/g, "'ve").replace(/ 're/g, "'re");
var create_pattern = (pattern, invert = true) => {
  if (pattern.Regex !== void 0) {
    let regex = pattern.Regex.replace(/\\([#&~])/g, "$1");
    regex = regex.replace(/\\A/g, "^").replace(/\\z/g, "$").replace(/\\Z/g, "(?=\\r?\\n?$)");
    for (const [key, value] of PROBLEMATIC_REGEX_MAP) {
      regex = regex.replaceAll(key, value);
    }
    try {
      return new RegExp(regex, "gu");
    } catch (error) {
      if (!(error instanceof SyntaxError) || !error.message.toLowerCase().includes("invalid property name"))
        throw error;
      let changed = false;
      const fixed = regex.replace(/(\\[pP])\{([^}=]+)\}/g, (_, p, n) => {
        try {
          new RegExp(`\\p{${n}}`, "u");
          return `${p}{${n}}`;
        } catch {
          changed = true;
          return `${p}{Script=${n}}`;
        }
      });
      if (!changed) throw error;
      try {
        return new RegExp(fixed, "gu");
      } catch (e) {
        throw error;
      }
    }
  } else if (pattern.String !== void 0) {
    const escaped = escape_reg_exp(pattern.String);
    return new RegExp(invert ? escaped : `(${escaped})`, "gu");
  } else {
    console.warn("Unknown pattern type:", pattern);
    return null;
  }
};
var escape_reg_exp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var fuse_unk = (arr, tokens_to_ids, unk_token_id) => {
  const fused = [];
  let i = 0;
  while (i < arr.length) {
    fused.push(arr[i]);
    const token_id = tokens_to_ids.get(arr[i]) ?? unk_token_id;
    if (token_id !== unk_token_id) {
      ++i;
      continue;
    }
    while (++i < arr.length && (tokens_to_ids.get(arr[i]) ?? unk_token_id) === unk_token_id) {
      if (tokens_to_ids.get(fused.at(-1)) !== unk_token_id) {
        fused[fused.length - 1] += arr[i];
      }
    }
  }
  return fused;
};
var is_chinese_char = (cp) => cp >= 19968 && cp <= 40959 || cp >= 13312 && cp <= 19903 || cp >= 131072 && cp <= 173791 || cp >= 173824 && cp <= 177983 || cp >= 177984 && cp <= 178207 || cp >= 178208 && cp <= 183983 || cp >= 63744 && cp <= 64255 || cp >= 194560 && cp <= 195103;
var is_integral_number = (x) => Number.isInteger(x) || typeof x === "bigint";
var len = (s) => {
  let length = 0;
  for (const c of s) ++length;
  return length;
};
var lowercase_and_remove_accents = (text) => remove_accents(text.toLowerCase());
var merge_arrays = (...arrs) => Array.prototype.concat.apply([], arrs);
var object_to_map = (obj) => new Map(Object.entries(obj));
var regex_split = (text, regex) => {
  const result = [];
  let prev = 0;
  for (const match of text.matchAll(regex)) {
    const full_match = match[0];
    if (prev < match.index) {
      result.push(text.slice(prev, match.index));
    }
    if (full_match.length > 0) {
      result.push(full_match);
    }
    prev = match.index + full_match.length;
  }
  if (prev < text.length) {
    result.push(text.slice(prev));
  }
  return result;
};
var remove_accents = (text) => text.replace(/\p{M}/gu, "");
var validate_object = (obj, name, required_keys = []) => {
  if (!obj || Array.isArray(obj) || typeof obj !== "object") {
    return `${name} must be a valid object`;
  }
  for (const key of required_keys) {
    if (!(key in obj)) {
      return `${name} must contain a "${key}" property`;
    }
  }
  return null;
};
var whitespace_split = (text) => text.match(/\S+/g) || [];
var Callable = class {
  /**
   * Creates a new instance of the Callable class.
   */
  constructor() {
    const closure = function(...args) {
      return closure._call(...args);
    };
    return Object.setPrototypeOf(closure, new.target.prototype);
  }
};
var Callable_default = Callable;
var Normalizer = class extends Callable_default {
  /**
   * @param config The configuration object for the normalizer.
   */
  constructor(config) {
    super();
    this.config = config;
  }
  /**
   * Alias for {@link Normalizer#normalize}.
   * @param text The text to normalize.
   * @returns The normalized text.
   */
  _call(text) {
    return this.normalize(text);
  }
};
var Normalizer_default = Normalizer;
var BertNormalizer = class extends Normalizer_default {
  /**
   * Adds whitespace around any CJK (Chinese, Japanese, or Korean) character in the input text.
   *
   * @param text The input text to tokenize.
   * @returns The tokenized text with whitespace added around CJK characters.
   */
  tokenize_chinese_chars(text) {
    const output = [];
    for (let i = 0; i < text.length; ++i) {
      const char = text[i];
      const cp = char.charCodeAt(0);
      if (is_chinese_char(cp)) {
        output.push(" ");
        output.push(char);
        output.push(" ");
      } else {
        output.push(char);
      }
    }
    return output.join("");
  }
  /**
   * Strips accents from the given text.
   * @param text The text to strip accents from.
   * @returns The text with accents removed.
   */
  strip_accents(text) {
    return text.normalize("NFD").replace(/\p{Mn}/gu, "");
  }
  /**
   * Checks whether `char` is a control character.
   * @param char The character to check.
   * @returns Whether `char` is a control character.
   */
  is_control(char) {
    switch (char) {
      case "	":
      case "\n":
      case "\r":
        return false;
      default:
        return /^\p{Cc}|\p{Cf}|\p{Co}|\p{Cs}$/u.test(char);
    }
  }
  /**
   * Performs invalid character removal and whitespace cleanup on text.
   * @param text The text to clean.
   * @returns The cleaned text.
   */
  clean_text(text) {
    const output = [];
    for (const char of text) {
      const cp = char.charCodeAt(0);
      if (cp === 0 || cp === 65533 || this.is_control(char)) {
        continue;
      }
      if (/^\s$/.test(char)) {
        output.push(" ");
      } else {
        output.push(char);
      }
    }
    return output.join("");
  }
  /**
   * Normalizes the given text based on the configuration.
   * @param text The text to normalize.
   * @returns The normalized text.
   */
  normalize(text) {
    if (this.config.clean_text) {
      text = this.clean_text(text);
    }
    if (this.config.handle_chinese_chars) {
      text = this.tokenize_chinese_chars(text);
    }
    if (this.config.lowercase) {
      text = text.toLowerCase();
      if (this.config.strip_accents !== false) {
        text = this.strip_accents(text);
      }
    } else if (this.config.strip_accents) {
      text = this.strip_accents(text);
    }
    return text;
  }
};
var BertNormalizer_default = BertNormalizer;
var Precompiled = class extends Normalizer_default {
  /**
   * Create a new instance of Precompiled normalizer.
   * @param config The configuration object.
   */
  constructor(config) {
    super(config);
    this.charsmap = config.precompiled_charsmap ?? null;
  }
  /**
   * Normalizes the given text by applying the precompiled charsmap.
   * @param text The text to normalize.
   * @returns The normalized text.
   */
  normalize(text) {
    text = text.replace(
      /[\u0001-\u0008\u000B\u000E-\u001F\u007F\u008F\u009F]/gm,
      ""
    );
    text = text.replace(
      /[\u0009\u000A\u000C\u000D\u00A0\u1680\u2000-\u200F\u2028\u2029\u202F\u205F\u2581\u3000\uFEFF\uFFFD]/gm,
      " "
    );
    if (text.includes("\uFF5E")) {
      const parts = text.split("\uFF5E");
      text = parts.map((part) => part.normalize("NFKC")).join("\uFF5E");
    } else {
      text = text.normalize("NFKC");
    }
    return text;
  }
};
var Precompiled_default = Precompiled;
var Sequence = class extends Normalizer_default {
  /**
   * Create a new instance of NormalizerSequence.
   * @param config The configuration object.
   */
  constructor(config) {
    super(config);
    this.normalizers = (config.normalizers ?? []).map(
      (x) => create_normalizer_default(x)
    );
  }
  /**
   * Apply a sequence of Normalizers to the input text.
   * @param text The text to normalize.
   * @returns The normalized text.
   */
  normalize(text) {
    return this.normalizers.reduce((t, normalizer) => {
      return normalizer ? normalizer.normalize(t) : t;
    }, text);
  }
};
var Sequence_default = Sequence;
var Replace = class extends Normalizer_default {
  /**
   * Normalize the input text by replacing the pattern with the content.
   * @param text The input text to be normalized.
   * @returns The normalized text after replacing the pattern with the content.
   */
  normalize(text) {
    const pattern = create_pattern(this.config.pattern ?? {});
    return pattern === null ? text : text.replaceAll(pattern, this.config.content ?? "");
  }
};
var Replace_default = Replace;
var UnicodeNormalizer = class extends Normalizer_default {
  constructor() {
    super(...arguments);
    this.form = "NFC";
  }
  /**
   * Normalize the input text by applying Unicode normalization.
   * @param text The input text to be normalized.
   * @returns The normalized text.
   */
  normalize(text) {
    text = text.normalize(this.form);
    return text;
  }
};
var UnicodeNormalizer_default = UnicodeNormalizer;
var NFC = class extends UnicodeNormalizer_default {
  constructor() {
    super(...arguments);
    this.form = "NFC";
  }
};
var NFC_default = NFC;
var NFD = class extends UnicodeNormalizer_default {
  constructor() {
    super(...arguments);
    this.form = "NFD";
  }
};
var NFD_default = NFD;
var NFKC = class extends UnicodeNormalizer_default {
  constructor() {
    super(...arguments);
    this.form = "NFKC";
  }
};
var NFKC_default = NFKC;
var NFKD = class extends UnicodeNormalizer_default {
  constructor() {
    super(...arguments);
    this.form = "NFKD";
  }
};
var NFKD_default = NFKD;
var Strip = class extends Normalizer_default {
  /**
   * Strip leading and/or trailing whitespace from the input text.
   * @param text The input text.
   * @returns The normalized text.
   */
  normalize(text) {
    if (this.config.strip_left && this.config.strip_right) {
      text = text.trim();
    } else {
      if (this.config.strip_left) {
        text = text.trimStart();
      }
      if (this.config.strip_right) {
        text = text.trimEnd();
      }
    }
    return text;
  }
};
var Strip_default = Strip;
var StripAccents = class extends Normalizer_default {
  /**
   * Remove all accents from the text.
   * @param text The input text.
   * @returns The normalized text without accents.
   */
  normalize(text) {
    return remove_accents(text);
  }
};
var StripAccents_default = StripAccents;
var Lowercase = class extends Normalizer_default {
  /**
   * Lowercases the input string.
   * @param {string} text The text to normalize.
   * @returns {string} The normalized text.
   */
  normalize(text) {
    return text.toLowerCase();
  }
};
var Lowercase_default = Lowercase;
var Prepend = class extends Normalizer_default {
  /**
   * Prepends the input string.
   * @param text The text to normalize.
   * @returns The normalized text.
   */
  normalize(text) {
    text = this.config.prepend + text;
    return text;
  }
};
var Prepend_default = Prepend;
function create_normalizer(config) {
  if (config === null) return null;
  switch (config.type) {
    case "BertNormalizer":
      return new BertNormalizer_default(config);
    case "Precompiled":
      return new Precompiled_default(config);
    case "Sequence":
      return new Sequence_default(config);
    case "Replace":
      return new Replace_default(config);
    case "NFC":
      return new NFC_default(config);
    case "NFD":
      return new NFD_default(config);
    case "NFKC":
      return new NFKC_default(config);
    case "NFKD":
      return new NFKD_default(config);
    case "Strip":
      return new Strip_default(config);
    case "StripAccents":
      return new StripAccents_default(config);
    case "Lowercase":
      return new Lowercase_default(config);
    case "Prepend":
      return new Prepend_default(config);
    default:
      throw new Error(`Unknown Normalizer type: ${config.type}`);
  }
}
var create_normalizer_default = create_normalizer;
var PreTokenizer = class extends Callable_default {
  /**
   * Tokenizes the given text into pre-tokens.
   * @param text The text or array of texts to pre-tokenize.
   * @param options Additional options for the pre-tokenization logic.
   * @returns An array of pre-tokens.
   */
  pre_tokenize(text, options) {
    return (Array.isArray(text) ? text.map((x) => this.pre_tokenize_text(x, options)) : this.pre_tokenize_text(text, options)).flat();
  }
  /**
   * Alias for {@link PreTokenizer#pre_tokenize}.
   * @param text The text or array of texts to pre-tokenize.
   * @param options Additional options for the pre-tokenization logic.
   * @returns An array of pre-tokens.
   */
  _call(text, options) {
    return this.pre_tokenize(text, options);
  }
};
var PreTokenizer_default = PreTokenizer;
var ByteLevel = class extends PreTokenizer_default {
  /**
   * Creates a new instance of the `ByteLevelPreTokenizer` class.
   * @param config The configuration object.
   */
  constructor(config) {
    super();
    this.config = config;
    this.add_prefix_space = this.config.add_prefix_space ?? false;
    this.trim_offsets = this.config.trim_offsets ?? false;
    this.use_regex = this.config.use_regex ?? true;
    this.pattern = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
    this.byte_encoder = BYTES_TO_UNICODE;
    this.text_encoder = new TextEncoder();
  }
  /**
   * Tokenizes a single piece of text using byte-level tokenization.
   * @param text The text to tokenize.
   * @param options Additional options for the pre-tokenization logic.
   * @returns An array of tokens.
   */
  pre_tokenize_text(text, options) {
    if (this.add_prefix_space && !text.startsWith(" ")) {
      text = " " + text;
    }
    const tokens = this.use_regex ? text.match(this.pattern) || [] : [text];
    return tokens.map(
      (token) => Array.from(
        this.text_encoder.encode(token),
        (byte) => this.byte_encoder[byte]
      ).join("")
    );
  }
};
var ByteLevel_default = ByteLevel;
var Whitespace = class extends PreTokenizer_default {
  /**
   * Pre-tokenizes the input text by splitting it on word boundaries.
   * @param text The text to be pre-tokenized.
   * @param options Additional options for the pre-tokenization logic.
   * @returns An array of tokens produced by splitting the input text on whitespace.
   */
  pre_tokenize_text(text, options) {
    return text.match(/\w+|[^\w\s]+/g) || [];
  }
};
var Whitespace_default = Whitespace;
var Metaspace = class extends PreTokenizer_default {
  /**
   * @param config The configuration object for the MetaspacePreTokenizer.
   */
  constructor(config) {
    super();
    this.replacement = config.replacement ?? "\u2581";
    this.str_rep = config.str_rep || this.replacement;
    this.prepend_scheme = config.prepend_scheme ?? "always";
  }
  /**
   * This method takes a string, replaces spaces with the replacement character,
   * adds a prefix space if requested, and returns a new list of tokens.
   * @param text The text to pre-tokenize.
   * @param options The options for the pre-tokenization.
   * @returns A new list of pre-tokenized tokens.
   */
  pre_tokenize_text(text, options) {
    const { section_index = void 0 } = options ?? {};
    let normalized = text.replaceAll(" ", this.str_rep);
    if (
      // We add a prefix space if:
      //  (1) The normalized token does not already start with the replacement character.
      !normalized.startsWith(this.replacement) && // and (2) either:
      //  (a) prepend_scheme is 'always'
      //  (b) prepend_scheme is 'first' and this is the first section
      (this.prepend_scheme === "always" || this.prepend_scheme === "first" && section_index === 0)
    ) {
      normalized = this.str_rep + normalized;
    }
    return [normalized];
  }
};
var Metaspace_default = Metaspace;
var Split = class extends PreTokenizer_default {
  /**
   * @param config The configuration options for the pre-tokenizer.
   */
  constructor(config) {
    super();
    this.config = config;
    this.pattern = create_pattern(
      this.config.pattern ?? {},
      this.config.invert ?? true
    );
  }
  /**
   * Tokenizes text by splitting it using the given pattern.
   * @param text The text to tokenize.
   * @returns An array of tokens.
   */
  pre_tokenize_text(text) {
    if (this.pattern === null) {
      return [];
    }
    if (this.config.invert) {
      return text.match(this.pattern) || [];
    } else if (this.config.behavior?.toLowerCase() === "removed") {
      return text.split(this.pattern).filter((x) => x);
    } else {
      return regex_split(text, this.pattern);
    }
  }
};
var Split_default = Split;
var Punctuation = class extends PreTokenizer_default {
  /**
   * @param config The configuration options for the pre-tokenizer.
   */
  constructor(config) {
    super();
    this.config = config;
    this.pattern = new RegExp(
      `[^${PUNCTUATION_REGEX}]+|[${PUNCTUATION_REGEX}]+`,
      "gu"
    );
  }
  /**
   * Tokenizes text by splitting it using the given pattern.
   * @param text The text to tokenize.
   * @returns An array of tokens.
   */
  pre_tokenize_text(text) {
    return text.match(this.pattern) || [];
  }
};
var Punctuation_default = Punctuation;
var Digits = class extends PreTokenizer_default {
  /**
   * @param config The configuration options for the pre-tokenizer.
   */
  constructor(config) {
    super();
    this.config = config;
    const digit_pattern = `[^\\d]+|\\d${this.config.individual_digits ? "" : "+"}`;
    this.pattern = new RegExp(digit_pattern, "gu");
  }
  /**
   * Tokenizes text by splitting it using the given pattern.
   * @param text The text to tokenize.
   * @returns An array of tokens.
   */
  pre_tokenize_text(text) {
    return text.match(this.pattern) || [];
  }
};
var Digits_default = Digits;
var BertPreTokenizer = class extends PreTokenizer_default {
  /**
   * A PreTokenizer that splits text into wordpieces using a basic tokenization scheme
   * similar to that used in the original implementation of BERT.
   */
  constructor() {
    super();
    this.pattern = new RegExp(
      `[^\\s${PUNCTUATION_REGEX}]+|[${PUNCTUATION_REGEX}]`,
      "gu"
    );
  }
  /**
   * Tokenizes a single text using the BERT pre-tokenization scheme.
   *
   * @param text The text to tokenize.
   * @param options Additional options for the pre-tokenization logic.
   * @returns An array of tokens.
   */
  pre_tokenize_text(text, options) {
    return text.trim().match(this.pattern) || [];
  }
};
var BertPreTokenizer_default = BertPreTokenizer;
var Replace2 = class extends PreTokenizer_default {
  /**
   * @param config The configuration options for the pre-tokenizer.
   */
  constructor(config) {
    super();
    this.config = config;
    this.pattern = create_pattern(this.config.pattern ?? {});
    this.content = this.config.content ?? "";
  }
  /**
   * Pre-tokenizes the input text by replacing certain characters.
   * @param text The text to be pre-tokenized.
   * @returns An array of tokens produced by replacing certain characters.
   */
  pre_tokenize_text(text) {
    if (this.pattern === null) {
      return [text];
    }
    return [text.replaceAll(this.pattern, this.config.content ?? "")];
  }
};
var Replace_default2 = Replace2;
var Sequence2 = class extends PreTokenizer_default {
  /**
   * Creates an instance of PreTokenizerSequence.
   * @param config The configuration object for the pre-tokenizer sequence.
   */
  constructor(config) {
    super();
    this.tokenizers = (config.pretokenizers ?? []).map(
      (x) => create_pre_tokenizer_default(x)
    );
  }
  /**
   * Applies each pre-tokenizer in the sequence to the input text in turn.
   * @param text The text to pre-tokenize.
   * @param options Additional options for the pre-tokenization logic.
   * @returns The pre-tokenized text.
   */
  pre_tokenize_text(text, options) {
    return this.tokenizers.reduce(
      (pre_tokenized_text, tokenizer) => {
        return tokenizer ? tokenizer.pre_tokenize(pre_tokenized_text, options) : pre_tokenized_text;
      },
      [text]
    );
  }
};
var Sequence_default2 = Sequence2;
var WhitespaceSplit = class extends PreTokenizer_default {
  /**
   * Pre-tokenizes the input text by splitting it on whitespace characters.
   * @param text The text to be pre-tokenized.
   * @returns An array of tokens produced by splitting the input text on whitespace.
   */
  pre_tokenize_text(text) {
    return whitespace_split(text);
  }
};
var WhitespaceSplit_default = WhitespaceSplit;
var FixedLength = class extends PreTokenizer_default {
  /**
   * @param config The configuration options for the pre-tokenizer.
   */
  constructor(config) {
    super();
    this.config = config;
    this._length = config.length;
  }
  /**
   * Pre-tokenizes the input text by splitting it into fixed-length tokens.
   * @param text The text to be pre-tokenized.
   * @returns An array of tokens produced by splitting the input text into fixed-length tokens.
   */
  pre_tokenize_text(text) {
    const tokens = [];
    for (let i = 0; i < text.length; i += this._length) {
      tokens.push(text.slice(i, i + this._length));
    }
    return tokens;
  }
};
var FixedLength_default = FixedLength;
function create_pre_tokenizer(config) {
  if (config === null) return null;
  switch (config.type) {
    case "BertPreTokenizer":
      return new BertPreTokenizer_default();
    case "Sequence":
      return new Sequence_default2(config);
    case "Whitespace":
      return new Whitespace_default();
    case "WhitespaceSplit":
      return new WhitespaceSplit_default();
    case "Metaspace":
      return new Metaspace_default(config);
    case "ByteLevel":
      return new ByteLevel_default(config);
    case "Split":
      return new Split_default(config);
    case "Punctuation":
      return new Punctuation_default(config);
    case "Digits":
      return new Digits_default(config);
    case "Replace":
      return new Replace_default2(config);
    case "FixedLength":
      return new FixedLength_default(config);
    default:
      throw new Error(`Unknown PreTokenizer type: ${config.type}`);
  }
}
var create_pre_tokenizer_default = create_pre_tokenizer;
var TokenizerModel = class extends Callable_default {
  /**
   * Creates a new instance of TokenizerModel.
   * @param config The configuration object for the TokenizerModel.
   */
  constructor(config) {
    super();
    this.config = config;
    this.vocab = [];
    this.tokens_to_ids = /* @__PURE__ */ new Map();
    this.unk_token_id = void 0;
    this.unk_token = void 0;
    this.end_of_word_suffix = void 0;
    this.fuse_unk = this.config.fuse_unk ?? false;
  }
  /**
   * Internal function to call the TokenizerModel instance.
   * @param tokens The tokens to encode.
   * @returns The encoded tokens.
   */
  _call(tokens) {
    let result = this.encode(tokens);
    if (this.fuse_unk) {
      result = fuse_unk(result, this.tokens_to_ids, this.unk_token_id);
    }
    return result;
  }
};
var TokenizerModel_default = TokenizerModel;
var WordPieceTokenizer = class extends TokenizerModel_default {
  /**
   * @param config The configuration object.
   */
  constructor(config) {
    super(config);
    this.max_input_chars_per_word = 100;
    this.tokens_to_ids = object_to_map(config.vocab);
    this.unk_token_id = this.tokens_to_ids.get(config.unk_token);
    this.unk_token = config.unk_token;
    this.max_input_chars_per_word = config.max_input_chars_per_word ?? 100;
    this.vocab = new Array(this.tokens_to_ids.size);
    for (const [key, value] of this.tokens_to_ids) {
      this.vocab[value] = key;
    }
  }
  /**
   * Encodes an array of tokens using WordPiece encoding.
   * @param tokens The tokens to encode.
   * @returns An array of encoded tokens.
   */
  encode(tokens) {
    const output_tokens = [];
    for (const token of tokens) {
      const chars = [...token];
      if (chars.length > this.max_input_chars_per_word) {
        output_tokens.push(this.unk_token);
        continue;
      }
      let is_unknown = false;
      let start = 0;
      const sub_tokens = [];
      while (start < chars.length) {
        let end = chars.length;
        let current_substring = null;
        while (start < end) {
          let substr = chars.slice(start, end).join("");
          if (start > 0) {
            substr = this.config.continuing_subword_prefix + substr;
          }
          if (this.tokens_to_ids.has(substr)) {
            current_substring = substr;
            break;
          }
          --end;
        }
        if (current_substring === null) {
          is_unknown = true;
          break;
        }
        sub_tokens.push(current_substring);
        start = end;
      }
      if (is_unknown) {
        output_tokens.push(this.unk_token);
      } else {
        output_tokens.push(...sub_tokens);
      }
    }
    return output_tokens;
  }
};
var WordPiece_default = WordPieceTokenizer;
var CharTrieNode = class _CharTrieNode {
  /**
   * Create a new CharTrieNode.
   * @param is_leaf Whether the node is a leaf node or not.
   * @param children A map containing the node's children, where the key is a character and the value is a `CharTrieNode`.
   */
  constructor(is_leaf, children) {
    this.is_leaf = is_leaf;
    this.children = children;
  }
  /**
   * Returns a new `CharTrieNode` instance with default values.
   * @returns A new `CharTrieNode` instance with `is_leaf` set to `false` and an empty `children` map.
   */
  static default() {
    return new _CharTrieNode(false, /* @__PURE__ */ new Map());
  }
};
var CharTrie = class {
  constructor() {
    this.root = CharTrieNode.default();
  }
  /**
   * Adds one or more `texts` to the trie.
   * @param texts The strings to add to the trie.
   */
  extend(texts) {
    for (const text of texts) {
      this.push(text);
    }
  }
  /**
   * Adds text to the trie.
   * @param text The string to add to the trie.
   */
  push(text) {
    let node = this.root;
    for (const ch of text) {
      let child = node.children.get(ch);
      if (child === void 0) {
        child = CharTrieNode.default();
        node.children.set(ch, child);
      }
      node = child;
    }
    node.is_leaf = true;
  }
  /**
   * Searches the trie for all strings with a common prefix of `text`.
   * @param text The common prefix to search for.
   * @yields Each string in the trie that has `text` as a prefix.
   */
  *common_prefix_search(text) {
    let node = this.root;
    if (node === void 0) return;
    let prefix = "";
    for (const ch of text) {
      prefix += ch;
      node = node.children.get(ch);
      if (node === void 0) return;
      if (node.is_leaf) {
        yield prefix;
      }
    }
  }
};
var CharTrie_default = CharTrie;
var TokenLatticeNode = class _TokenLatticeNode {
  /**
   * Represents a node in a token lattice for a given sentence.
   * @param token_id The ID of the token associated with this node.
   * @param node_id The ID of this node.
   * @param pos The starting position of the token in the sentence.
   * @param length The length of the token.
   * @param score The score associated with the token.
   */
  constructor(token_id, node_id, pos, length, score) {
    this.token_id = token_id;
    this.node_id = node_id;
    this.pos = pos;
    this.length = length;
    this.score = score;
    this.prev = null;
    this.backtrace_score = 0;
  }
  /**
   * Returns a clone of this node.
   * @returns A clone of this node.
   */
  clone() {
    const n = new _TokenLatticeNode(
      this.token_id,
      this.node_id,
      this.pos,
      this.length,
      this.score
    );
    n.prev = this.prev;
    n.backtrace_score = this.backtrace_score;
    return n;
  }
};
var TokenLattice = class {
  /**
   * Creates a new TokenLattice instance.
   *
   * @param sentence The input sentence to be tokenized.
   * @param bos_token_id The beginning-of-sequence token ID.
   * @param eos_token_id The end-of-sequence token ID.
   */
  constructor(sentence, bos_token_id, eos_token_id) {
    this.chars = Array.from(sentence);
    this.len = this.chars.length;
    this.bos_token_id = bos_token_id;
    this.eos_token_id = eos_token_id;
    this.nodes = [];
    this.begin_nodes = Array.from(
      { length: this.len + 1 },
      () => []
    );
    this.end_nodes = Array.from({ length: this.len + 1 }, () => []);
    const bos = new TokenLatticeNode(this.bos_token_id ?? 0, 0, 0, 0, 0);
    const eos = new TokenLatticeNode(
      this.eos_token_id ?? 0,
      1,
      this.len,
      0,
      0
    );
    this.nodes.push(bos.clone());
    this.nodes.push(eos.clone());
    this.begin_nodes[this.len].push(eos);
    this.end_nodes[0].push(bos);
  }
  /**
   * Inserts a new token node into the token lattice.
   *
   * @param pos The starting position of the token.
   * @param length The length of the token.
   * @param score The score of the token.
   * @param token_id The token ID of the token.
   */
  insert(pos, length, score, token_id) {
    const node_id = this.nodes.length;
    const node = new TokenLatticeNode(token_id, node_id, pos, length, score);
    this.begin_nodes[pos].push(node);
    this.end_nodes[pos + length].push(node);
    this.nodes.push(node);
  }
  /**
   * Implements the Viterbi algorithm to compute the most likely sequence of tokens.
   *
   * @returns The most likely sequence of tokens.
   */
  viterbi() {
    const len2 = this.len;
    let pos = 0;
    while (pos <= len2) {
      if (this.begin_nodes[pos].length == 0) {
        return [];
      }
      for (let rnode of this.begin_nodes[pos]) {
        rnode.prev = null;
        let best_score = 0;
        let best_node = null;
        for (let lnode of this.end_nodes[pos]) {
          const score = lnode.backtrace_score + rnode.score;
          if (best_node === null || score > best_score) {
            best_node = lnode.clone();
            best_score = score;
          }
        }
        if (best_node !== null) {
          rnode.prev = best_node;
          rnode.backtrace_score = best_score;
        } else {
          return [];
        }
      }
      ++pos;
    }
    const results = [];
    const root = this.begin_nodes[len2][0];
    const prev = root.prev;
    if (prev === null) {
      return [];
    }
    let node = prev.clone();
    while (node.prev !== null) {
      results.push(node.clone());
      const n = node.clone();
      node = n.prev.clone();
    }
    results.reverse();
    return results;
  }
  /**
   * Get the text piece for a given node.
   * @param node The node to get the piece for.
   * @returns The array of nodes representing the most likely sequence of tokens.
   */
  piece(node) {
    return this.chars.slice(node.pos, node.pos + node.length).join("");
  }
  /**
   * @returns The most likely sequence of tokens.
   */
  tokens() {
    const nodes = this.viterbi();
    return nodes.map((x) => this.piece(x));
  }
  /**
   * @returns The most likely sequence of token ids.
   */
  token_ids() {
    const nodes = this.viterbi();
    return nodes.map((x) => x.token_id);
  }
};
var TokenLattice_default = TokenLattice;
function min(arr) {
  if (arr.length === 0) throw new Error("Array must not be empty");
  let min_value = arr[0];
  let index_of_min = 0;
  for (let i = 1; i < arr.length; ++i) {
    if (arr[i] < min_value) {
      min_value = arr[i];
      index_of_min = i;
    }
  }
  return [min_value, index_of_min];
}
var Unigram = class extends TokenizerModel_default {
  /**
   * Create a new Unigram tokenizer model.
   * @param config The configuration object for the Unigram model.
   * @param eos_token
   */
  constructor(config, eos_token) {
    super(config);
    const vocab_size = config.vocab.length;
    this.vocab = new Array(vocab_size);
    this.scores = new Array(vocab_size);
    for (let i = 0; i < vocab_size; ++i) {
      [this.vocab[i], this.scores[i]] = config.vocab[i];
    }
    this.unk_token_id = config.unk_id;
    this.unk_token = this.vocab[config.unk_id];
    this.tokens_to_ids = new Map(this.vocab.map((x, i) => [x, i]));
    this.bos_token = " ";
    this.bos_token_id = this.tokens_to_ids.get(this.bos_token);
    this.eos_token = eos_token;
    this.eos_token_id = this.tokens_to_ids.get(this.eos_token);
    this.unk_token = this.vocab[this.unk_token_id];
    this.min_score = min(this.scores)[0];
    this.unk_score = this.min_score - 10;
    this.scores[this.unk_token_id] = this.unk_score;
    this.trie = new CharTrie_default();
    this.trie.extend(this.vocab);
    this.fuse_unk = true;
  }
  /**
   * Populates lattice nodes.
   * @param lattice The token lattice to populate with nodes.
   */
  populate_nodes(lattice) {
    const chars = lattice.chars;
    const mblen = 1;
    let begin_pos = 0;
    while (begin_pos < chars.length) {
      let has_single_node = false;
      const tokens = [];
      const sliced = chars.slice(begin_pos).join("");
      const prefixed_tokens = this.trie.common_prefix_search(sliced);
      for (const token of prefixed_tokens) {
        tokens.push(token);
        const token_id = this.tokens_to_ids.get(token);
        const token_score = this.scores[token_id];
        const n = len(token);
        lattice.insert(begin_pos, n, token_score, token_id);
        if (!has_single_node && n === mblen) {
          has_single_node = true;
        }
      }
      if (!has_single_node) {
        lattice.insert(begin_pos, mblen, this.unk_score, this.unk_token_id);
      }
      begin_pos += mblen;
    }
  }
  /**
   * Encodes an array of tokens into an array of subtokens using the unigram model.
   *
   * @param normalized The normalized string.
   * @returns An array of subtokens obtained by encoding the input tokens using the unigram model.
   */
  tokenize(normalized) {
    const lattice = new TokenLattice_default(
      normalized,
      this.bos_token_id,
      this.eos_token_id
    );
    this.populate_nodes(lattice);
    return lattice.tokens();
  }
  /**
   * Encodes an array of tokens using Unigram encoding.
   * @param tokens The tokens to encode.
   * @returns An array of encoded tokens.
   */
  encode(tokens) {
    const to_return = [];
    for (const token of tokens) {
      const tokenized = this.tokenize(token);
      to_return.push(...tokenized);
    }
    return to_return;
  }
};
var Unigram_default = Unigram;
var PriorityQueue = class {
  /**
   * Create a new PriorityQueue.
   * @param comparator Comparator function to determine priority. Defaults to a MaxHeap.
   * @param max_size Maximum size of the queue. Defaults to Infinity.
   */
  constructor(comparator = (a, b) => a > b, max_size = Infinity) {
    this._heap = [];
    this._comparator = comparator;
    this._max_size = max_size;
  }
  /**
   * The size of the queue
   */
  get size() {
    return this._heap.length;
  }
  /**
   * Check if the queue is empty.
   * @returns `true` if the queue is empty, `false` otherwise.
   */
  is_empty() {
    return this.size === 0;
  }
  /**
   * Return the element with the highest priority in the queue.
   * @returns The highest priority element in the queue.
   */
  peek() {
    return this._heap[0];
  }
  /**
   * Add one or more elements to the queue.
   * @param values The values to push into the queue.
   * @returns The new size of the queue.
   */
  push(...values) {
    return this.extend(values);
  }
  /**
   * Add multiple elements to the queue.
   * @param values The values to push into the queue.
   * @returns The new size of the queue.
   */
  extend(values) {
    for (const value of values) {
      if (this.size < this._max_size) {
        this._heap.push(value);
        this._sift_up();
      } else {
        const smallest = this._smallest();
        if (this._comparator(value, this._heap[smallest])) {
          this._heap[smallest] = value;
          this._sift_up_from(smallest);
        }
      }
    }
    return this.size;
  }
  /**
   * Remove and return the element with the highest priority in the queue.
   * @returns The element with the highest priority in the queue.
   */
  pop() {
    const popped_value = this.peek();
    const bottom = this.size - 1;
    if (bottom > 0) {
      this._swap(0, bottom);
    }
    this._heap.pop();
    this._sift_down();
    return popped_value;
  }
  /**
   * Replace the element with the highest priority in the queue with a new value.
   * @param value The new value.
   * @returns The replaced value.
   */
  replace(value) {
    const replaced_value = this.peek();
    this._heap[0] = value;
    this._sift_down();
    return replaced_value;
  }
  /**
   * Compute the index for the parent of the node at index `i`.
   * @param i The index of the node to get the parent of.
   * @returns The index of the parent node.
   * @private
   */
  _parent(i) {
    return (i + 1 >>> 1) - 1;
  }
  /**
   * Compute the index for the left child of the node at index `i`.
   * @param i The index of the node to get the left child of.
   * @returns The index of the left child.
   * @private
   */
  _left(i) {
    return (i << 1) + 1;
  }
  /**
   * Compute the index for the right child of the node at index `i`.
   * @param i The index of the node to get the right child of.
   * @returns The index of the right child.
   * @private
   */
  _right(i) {
    return i + 1 << 1;
  }
  /**
   * Check if the element at index `i` is greater than the element at index `j`.
   * @param i The index of the first element to compare.
   * @param j The index of the second element to compare.
   * @returns `true` if the element at index `i` is greater than the element at index `j`, `false` otherwise.
   * @private
   */
  _greater(i, j) {
    return this._comparator(this._heap[i], this._heap[j]);
  }
  /**
   * Swap the elements at indices `i` and `j`.
   * @param i The index of the first element to swap.
   * @param j The index of the second element to swap.
   * @private
   */
  _swap(i, j) {
    const temp = this._heap[i];
    this._heap[i] = this._heap[j];
    this._heap[j] = temp;
  }
  /**
   * Maintain the heap property by updating positions in the heap,
   * starting at the last element and moving up the heap.
   * @private
   */
  _sift_up() {
    this._sift_up_from(this.size - 1);
  }
  /**
   * Helper function to sift up from a given node.
   * @param node The index of the node to start sifting up from.
   */
  _sift_up_from(node) {
    while (node > 0 && this._greater(node, this._parent(node))) {
      this._swap(node, this._parent(node));
      node = this._parent(node);
    }
  }
  /**
   * Maintain the heap property by updating positions in the heap,
   * starting at the first element and moving down the heap.
   * @private
   */
  _sift_down() {
    let node = 0;
    while (this._left(node) < this.size && this._greater(this._left(node), node) || this._right(node) < this.size && this._greater(this._right(node), node)) {
      const max_child = this._right(node) < this.size && this._greater(this._right(node), this._left(node)) ? this._right(node) : this._left(node);
      this._swap(node, max_child);
      node = max_child;
    }
  }
  /**
   * Get the index of the smallest element in the heap. Since we use an array-based heap,
   * the index can be computed without needing to traverse the heap.
   * @private
   */
  _smallest() {
    return 2 ** Math.floor(Math.log2(this.size)) - 1;
  }
};
var PriorityQueue_default = PriorityQueue;
var LRUCache = class {
  /**
   * Creates an LRUCache instance.
   * @param capacity The maximum number of items the cache can hold.
   */
  constructor(capacity) {
    this.capacity = capacity;
    this.cache = /* @__PURE__ */ new Map();
  }
  /**
   * Retrieves the value associated with the given key and marks the key as recently used.
   * @param key The key to retrieve.
   * @returns The value associated with the key, or undefined if the key does not exist.
   */
  get(key) {
    if (!this.cache.has(key)) return void 0;
    const value = this.cache.get(key);
    this.cache.delete(key);
    this.cache.set(key, value);
    return value;
  }
  /**
   * Inserts or updates the key-value pair in the cache.
   * If the key already exists, it is updated and marked as recently used.
   * If the cache exceeds its capacity, the least recently used item is evicted.
   * @param key The key to add or update.
   * @param value The value to associate with the key.
   */
  put(key, value) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    this.cache.set(key, value);
    if (this.cache.size > this.capacity) {
      this.cache.delete(this.cache.keys().next().value);
    }
  }
  /**
   * Clears the cache.
   */
  clear() {
    this.cache.clear();
  }
};
var LRUCache_default = LRUCache;
var BPE = class extends TokenizerModel_default {
  /**
   * Create a BPE instance.
   * @param config The configuration object for BPE.
   */
  constructor(config) {
    super(config);
    this.tokens_to_ids = object_to_map(config.vocab);
    this.unk_token_id = this.tokens_to_ids.get(config.unk_token);
    this.unk_token = config.unk_token;
    this.vocab = new Array(this.tokens_to_ids.size);
    for (const [key, value] of this.tokens_to_ids) {
      this.vocab[value] = key;
    }
    const use_new_merge_format = Array.isArray(config.merges[0]);
    this.merges = use_new_merge_format ? config.merges : config.merges.map(
      (x) => x.split(" ", 2)
    );
    this.bpe_ranks = new Map(this.merges.map((x, i) => [JSON.stringify(x), i]));
    this.end_of_word_suffix = config.end_of_word_suffix;
    this.continuing_subword_suffix = config.continuing_subword_suffix ?? null;
    this.byte_fallback = this.config.byte_fallback ?? false;
    if (this.byte_fallback) {
      this.text_encoder = new TextEncoder();
    }
    this.ignore_merges = this.config.ignore_merges ?? false;
    this.max_length_to_cache = 256;
    this.cache_capacity = 1e4;
    this.cache = new LRUCache_default(this.cache_capacity);
  }
  /**
   * Clears the cache.
   */
  clear_cache() {
    this.cache.clear();
  }
  /**
   * Apply Byte-Pair-Encoding (BPE) to a given token. Efficient heap-based priority
   * queue implementation adapted from https://github.com/belladoreai/llama-tokenizer-js.
   * @param token The token to encode.
   * @returns The BPE encoded tokens.
   */
  bpe(token) {
    if (token.length === 0) {
      return [];
    }
    const cached = this.cache.get(token);
    if (cached !== void 0) {
      return cached;
    }
    const word = Array.from(token);
    if (this.end_of_word_suffix) {
      word[word.length - 1] += this.end_of_word_suffix;
    }
    let result = [];
    if (word.length > 1) {
      const queue = new PriorityQueue_default((a, b) => a.score < b.score);
      let starting_node = {
        token: word[0],
        bias: 0,
        prev: null,
        next: null
      };
      let previous_node = starting_node;
      for (let i = 1; i < word.length; ++i) {
        const current_node = {
          bias: i / word.length,
          // Add fractional component to break ties
          token: word[i],
          prev: previous_node,
          next: null
        };
        previous_node.next = current_node;
        this.add_node(queue, previous_node);
        previous_node = current_node;
      }
      while (!queue.is_empty()) {
        const node = queue.pop();
        if (node.deleted || !node.next || node.next.deleted) continue;
        node.deleted = true;
        node.next.deleted = true;
        if (node.prev) {
          const new_previous_node = { ...node.prev };
          node.prev.deleted = true;
          node.prev = new_previous_node;
          if (new_previous_node.prev) {
            new_previous_node.prev.next = new_previous_node;
          } else {
            starting_node = new_previous_node;
          }
        }
        const merged = {
          token: node.token + node.next.token,
          bias: node.bias,
          prev: node.prev,
          next: node.next.next
        };
        if (merged.prev) {
          merged.prev.next = merged;
          this.add_node(queue, merged.prev);
        } else {
          starting_node = merged;
        }
        if (merged.next) {
          merged.next.prev = merged;
          this.add_node(queue, merged);
        }
      }
      for (let current_node = starting_node; current_node !== null; current_node = current_node.next) {
        result.push(current_node.token);
      }
    } else {
      result = word;
    }
    if (this.continuing_subword_suffix) {
      for (let i = 0; i < result.length - 1; ++i) {
        result[i] += this.continuing_subword_suffix;
      }
    }
    if (token.length < this.max_length_to_cache) {
      this.cache.put(token, result);
    }
    return result;
  }
  /**
   * Helper function to add a node to the priority queue.
   * @param queue
   * @param node
   */
  add_node(queue, node) {
    const rank = this.bpe_ranks.get(
      JSON.stringify([node.token, node.next.token])
    );
    if (rank !== void 0) {
      node.score = rank + node.bias;
      queue.push(node);
    }
  }
  /**
   * Encodes the input sequence of tokens using the BPE algorithm and returns the resulting subword tokens.
   * @param tokens The input sequence of tokens to encode.
   * @returns The resulting subword tokens after applying the BPE algorithm to the input sequence of tokens.
   */
  encode(tokens) {
    const output_tokens = [];
    for (const token of tokens) {
      if (this.ignore_merges && this.tokens_to_ids.has(token)) {
        output_tokens.push(token);
        continue;
      }
      const bpe_token_list = this.bpe(token);
      for (const t of bpe_token_list) {
        if (this.tokens_to_ids.has(t)) {
          output_tokens.push(t);
        } else if (this.byte_fallback) {
          const byte_tokens = Array.from(this.text_encoder.encode(t)).map(
            (x) => `<0x${x.toString(16).toUpperCase().padStart(2, "0")}>`
          );
          if (byte_tokens.every((x) => this.tokens_to_ids.has(x))) {
            output_tokens.push(...byte_tokens);
          } else if (this.unk_token != null) {
            output_tokens.push(this.unk_token);
          }
        } else if (this.unk_token != null) {
          output_tokens.push(this.unk_token);
        }
      }
    }
    return output_tokens;
  }
};
var BPE_default = BPE;
var Legacy = class extends TokenizerModel_default {
  /**
   * Create a Legacy tokenizer model instance.
   * @param config The configuration object for Legacy tokenizer model.
   * @param more_config Additional configuration object for the Legacy tokenizer model.
   */
  constructor(config, more_config) {
    super(config);
    const vocab = config.vocab;
    this.tokens_to_ids = object_to_map(
      more_config.target_lang ? vocab[more_config.target_lang] : vocab
    );
    this.bos_token = more_config.bos_token;
    this.bos_token_id = this.tokens_to_ids.get(this.bos_token);
    this.eos_token = more_config.eos_token;
    this.eos_token_id = this.tokens_to_ids.get(this.eos_token);
    this.pad_token = more_config.pad_token;
    this.pad_token_id = this.tokens_to_ids.get(this.pad_token);
    this.unk_token = more_config.unk_token;
    this.unk_token_id = this.tokens_to_ids.get(this.unk_token);
    this.vocab = new Array(this.tokens_to_ids.size);
    for (const [key, value] of this.tokens_to_ids) {
      this.vocab[value] = key;
    }
  }
  encode(tokens) {
    return tokens;
  }
};
var Legacy_default = Legacy;
function create_tokenizer_model(model_config, config) {
  switch (model_config.type) {
    case "WordPiece":
      return new WordPiece_default(model_config);
    case "Unigram":
      return new Unigram_default(model_config, config.eos_token);
    case "BPE":
      return new BPE_default(model_config);
    default:
      if (model_config.vocab) {
        if (Array.isArray(model_config.vocab)) {
          return new Unigram_default(model_config, config.eos_token);
        } else if (Object.hasOwn(model_config, "continuing_subword_prefix") && Object.hasOwn(model_config, "unk_token")) {
          if (Object.hasOwn(model_config, "merges")) {
            return new BPE_default(model_config);
          } else {
            return new WordPiece_default(model_config);
          }
        } else {
          return new Legacy_default(model_config, {
            target_lang: config.target_lang,
            bos_token: config.bos_token,
            eos_token: config.eos_token,
            pad_token: config.pad_token,
            unk_token: config.unk_token
          });
        }
      }
      throw new Error(
        `Unknown TokenizerModel type: ${model_config?.type}`
      );
  }
}
var create_tokenizer_model_default = create_tokenizer_model;
var PostProcessor = class extends Callable_default {
  /**
   * @param config The configuration for the post-processor.
   */
  constructor(config) {
    super();
    this.config = config;
  }
  /**
   * Alias for {@link PostProcessor#post_process}.
   * @param tokens The text or array of texts to post-process.
   * @param args Additional arguments required by the post-processing logic.
   * @returns The post-processed tokens.
   */
  _call(tokens, ...args) {
    return this.post_process(tokens, ...args);
  }
};
var PostProcessor_default = PostProcessor;
var TemplateProcessing = class extends PostProcessor_default {
  /**
   * Replaces special tokens in the template with actual tokens.
   * @param tokens The list of tokens for the first sequence.
   * @param tokens_pair The list of tokens for the second sequence (optional).
   * @param add_special_tokens Whether to add the special tokens to the beginning and end of the input.
   * @returns An object containing the list of tokens with the special tokens replaced with actual tokens.
   */
  post_process(tokens, tokens_pair = null, add_special_tokens = true) {
    const type = tokens_pair === null ? this.config.single : this.config.pair;
    let processed_tokens = [];
    let types = [];
    for (const item of type) {
      if ("SpecialToken" in item) {
        if (add_special_tokens) {
          processed_tokens.push(item.SpecialToken.id);
          types.push(item.SpecialToken.type_id);
        }
      } else if ("Sequence" in item) {
        if (item.Sequence.id === "A") {
          processed_tokens = merge_arrays(processed_tokens, tokens);
          types = merge_arrays(
            types,
            new Array(tokens.length).fill(item.Sequence.type_id)
          );
        } else if (item.Sequence.id === "B") {
          processed_tokens = merge_arrays(processed_tokens, tokens_pair);
          types = merge_arrays(
            types,
            new Array(tokens_pair.length).fill(item.Sequence.type_id)
          );
        }
      }
    }
    return { tokens: processed_tokens, token_type_ids: types };
  }
};
var TemplateProcessing_default = TemplateProcessing;
var ByteLevel2 = class extends PostProcessor_default {
  /**
   * Post process the given tokens.
   * @param tokens The list of tokens for the first sequence.
   * @param tokens_pair The list of tokens for the second sequence (optional).
   * @returns An object containing the post-processed tokens.
   */
  post_process(tokens, tokens_pair = null) {
    return { tokens, tokens_pair };
  }
};
var ByteLevel_default2 = ByteLevel2;
var BertProcessing = class extends PostProcessor_default {
  /**
   * @param config The configuration for the post-processor.
   * @param config.cls The special tokens to add to the beginning of the input.
   * @param config.sep The special tokens to add to the end of the input.
   */
  constructor(config) {
    super(config);
    this.sep = config.sep;
    this.cls = config.cls;
  }
  /**
   * Adds the special tokens to the beginning and end of the input.
   * @param tokens The input tokens.
   * @param tokens_pair An optional second set of input tokens.
   * @param add_special_tokens Whether to add the special tokens to the beginning and end of the input.
   * @returns The post-processed tokens with the special tokens added to the beginning and end.
   */
  post_process(tokens, tokens_pair = null, add_special_tokens = true) {
    if (add_special_tokens) {
      tokens = merge_arrays([this.cls[0]], tokens, [this.sep[0]]);
    }
    let token_type_ids = new Array(tokens.length).fill(0);
    if (tokens_pair) {
      const middle = [];
      const after = add_special_tokens ? [this.sep[0]] : [];
      tokens = merge_arrays(tokens, middle, tokens_pair, after);
      token_type_ids = merge_arrays(
        token_type_ids,
        new Array(tokens_pair.length + middle.length + after.length).fill(1)
      );
    }
    return { tokens, token_type_ids };
  }
};
var BertProcessing_default = BertProcessing;
var RobertaProcessing = class extends PostProcessor_default {
  /**
   * @param config The configuration for the post-processor.
   * @param config.cls The special tokens to add to the beginning of the input.
   * @param config.sep The special tokens to add to the end of the input.
   */
  constructor(config) {
    super(config);
    this.sep = config.sep;
    this.cls = config.cls;
  }
  /**
   * Adds the special tokens to the beginning and end of the input.
   * @param tokens The input tokens.
   * @param tokens_pair An optional second set of input tokens.
   * @param add_special_tokens Whether to add the special tokens to the beginning and end of the input.
   * @returns The post-processed tokens with the special tokens added to the beginning and end.
   */
  post_process(tokens, tokens_pair, add_special_tokens = true) {
    if (add_special_tokens) {
      tokens = merge_arrays([this.cls[0]], tokens, [this.sep[0]]);
    }
    let token_type_ids = new Array(tokens.length).fill(0);
    if (tokens_pair) {
      const middle = add_special_tokens ? [this.sep[0]] : [];
      const after = add_special_tokens ? [this.sep[0]] : [];
      tokens = merge_arrays(tokens, middle, tokens_pair, after);
      token_type_ids = merge_arrays(
        token_type_ids,
        new Array(tokens_pair.length + middle.length + after.length).fill(1)
      );
    }
    return { tokens, token_type_ids };
  }
};
var RobertaProcessing_default = RobertaProcessing;
var Sequence3 = class extends PostProcessor_default {
  /**
   * Creates a new instance of Sequence post-processor.
   * @param config The configuration object.
   */
  constructor(config) {
    super(config);
    this.processors = (config.processors ?? []).map((x) => create_post_processor_default(x));
  }
  /**
   * Post process the given tokens.
   * @param tokens The list of tokens for the first sequence.
   * @param tokens_pair The list of tokens for the second sequence (optional).
   * @param add_special_tokens Whether to add the special tokens to the beginning and end of the input.
   * @returns An object containing the post-processed tokens.
   */
  post_process(tokens, tokens_pair = null, add_special_tokens = true) {
    let processed_tokens = { tokens, tokens_pair };
    for (const processor of this.processors) {
      processed_tokens = processor.post_process(
        processed_tokens.tokens,
        processed_tokens.tokens_pair,
        add_special_tokens
      );
    }
    return processed_tokens;
  }
};
var Sequence_default3 = Sequence3;
function create_post_processor(config) {
  if (config === null) return null;
  switch (config.type) {
    case "TemplateProcessing":
      return new TemplateProcessing_default(config);
    case "ByteLevel":
      return new ByteLevel_default2(config);
    case "BertProcessing":
      return new BertProcessing_default(config);
    case "RobertaProcessing":
      return new RobertaProcessing_default(config);
    case "Sequence":
      return new Sequence_default3(config);
    default:
      throw new Error(`Unknown PostProcessor type: ${config.type}`);
  }
}
var create_post_processor_default = create_post_processor;
var Decoder = class extends Callable_default {
  /**
   * Creates an instance of `Decoder`.
   * @param config The configuration object.
   **/
  constructor(config) {
    super();
    this.config = config;
    this.added_tokens = [];
    this.end_of_word_suffix = null;
    this.trim_offsets = "trim_offsets" in config ? config.trim_offsets : false;
  }
  /**
   * Calls the `decode` method.
   *
   * @param tokens The list of tokens.
   * @returns The decoded string.
   */
  _call(tokens) {
    return this.decode(tokens);
  }
  /**
   * Decodes a list of tokens.
   * @param tokens The list of tokens.
   * @returns The decoded string.
   */
  decode(tokens) {
    return this.decode_chain(tokens).join("");
  }
};
var Decoder_default = Decoder;
var ByteLevel3 = class extends Decoder_default {
  /**
   * Create a `ByteLevelDecoder` object.
   */
  constructor(config) {
    super(config);
    this.byte_decoder = UNICODE_TO_BYTES;
    this.text_decoder = new TextDecoder("utf-8", {
      fatal: false,
      // eslint-disable-next-line @typescript-eslint/naming-convention
      ignoreBOM: true
    });
    this.end_of_word_suffix = null;
  }
  /**
   * Convert an array of tokens to string by decoding each byte.
   * @param tokens Array of tokens to be decoded.
   * @returns The decoded string.
   */
  convert_tokens_to_string(tokens) {
    const text = tokens.join("");
    const byte_array = new Uint8Array(
      [...text].map((c) => this.byte_decoder[c])
    );
    return this.text_decoder.decode(byte_array);
  }
  decode_chain(tokens) {
    const sub_texts = [];
    let current_sub_text = [];
    for (const token of tokens) {
      if (this.added_tokens.find((x) => x.content === token) !== void 0) {
        if (current_sub_text.length > 0) {
          sub_texts.push(this.convert_tokens_to_string(current_sub_text));
          current_sub_text = [];
        }
        sub_texts.push(token);
      } else {
        current_sub_text.push(token);
      }
    }
    if (current_sub_text.length > 0) {
      sub_texts.push(this.convert_tokens_to_string(current_sub_text));
    }
    return sub_texts;
  }
};
var ByteLevel_default3 = ByteLevel3;
var WordPiece = class extends Decoder_default {
  /**
   * Creates a new instance of WordPieceDecoder.
   * @param config The configuration object.
   */
  constructor(config) {
    super(config);
    this.cleanup = config.cleanup;
  }
  decode_chain(tokens) {
    return tokens.map((token, i) => {
      if (i !== 0) {
        const prefix = this.config.prefix;
        if (prefix && token.startsWith(prefix)) {
          token = token.replace(prefix, "");
        } else {
          token = " " + token;
        }
      }
      if (this.cleanup) {
        token = clean_up_tokenization(token);
      }
      return token;
    });
  }
};
var WordPiece_default2 = WordPiece;
var Metaspace2 = class extends Decoder_default {
  /**
   * Constructs a new MetaspaceDecoder object.
   * @param config The configuration object for the MetaspaceDecoder.
   */
  constructor(config) {
    super(config);
    this.replacement = config.replacement ?? "\u2581";
  }
  decode_chain(tokens) {
    const result = [];
    for (let i = 0; i < tokens.length; ++i) {
      let normalized = tokens[i].replaceAll(this.replacement, " ");
      if (i == 0 && normalized.startsWith(" ")) {
        normalized = normalized.substring(1);
      }
      result.push(normalized);
    }
    return result;
  }
};
var Metaspace_default2 = Metaspace2;
var BPE2 = class extends Decoder_default {
  constructor(config) {
    super(config);
    this.suffix = config.suffix ?? "";
  }
  decode_chain(tokens) {
    return tokens.map((token, i) => {
      return token.replaceAll(this.suffix, i === tokens.length - 1 ? "" : " ");
    });
  }
};
var BPE_default2 = BPE2;
var CTC = class extends Decoder_default {
  constructor(config) {
    super(config);
    this.pad_token = config.pad_token ?? "";
    this.word_delimiter_token = config.word_delimiter_token ?? "";
    this.cleanup = config.cleanup;
  }
  /**
   * Converts a connectionist-temporal-classification (CTC) output tokens into a single string.
   * @param tokens Array of tokens to be decoded.
   * @returns The decoded string.
   */
  convert_tokens_to_string(tokens) {
    if (tokens.length === 0) return "";
    const grouped_tokens = [tokens[0]];
    for (let i = 1; i < tokens.length; ++i) {
      if (tokens[i] !== grouped_tokens.at(-1)) {
        grouped_tokens.push(tokens[i]);
      }
    }
    const filtered_tokens = grouped_tokens.filter(
      (token) => token !== this.pad_token
    );
    let text = filtered_tokens.join("");
    if (this.cleanup) {
      text = clean_up_tokenization(text).replaceAll(this.word_delimiter_token, " ").trim();
    }
    return text;
  }
  decode_chain(tokens) {
    return [this.convert_tokens_to_string(tokens)];
  }
};
var CTC_default = CTC;
var Sequence4 = class extends Decoder_default {
  /**
   * Creates a new instance of DecoderSequence.
   * @param config The configuration object.
   */
  constructor(config) {
    super(config);
    this.decoders = (config.decoders ?? []).map((x) => create_decoder_default(x));
  }
  decode_chain(tokens) {
    return this.decoders.reduce((toks, decoder) => {
      return decoder.decode_chain(toks);
    }, tokens);
  }
};
var Sequence_default4 = Sequence4;
var Replace3 = class extends Decoder_default {
  decode_chain(tokens) {
    const pattern = create_pattern(this.config.pattern);
    const content = this.config.content ?? "";
    return pattern === null ? tokens : tokens.map((token) => token.replaceAll(pattern, content));
  }
};
var Replace_default3 = Replace3;
var Fuse = class extends Decoder_default {
  decode_chain(tokens) {
    return [tokens.join("")];
  }
};
var Fuse_default = Fuse;
var Strip2 = class extends Decoder_default {
  constructor(config) {
    super(config);
    this.content = config.content ?? "";
    this.start = config.start ?? 0;
    this.stop = config.stop ?? 0;
  }
  decode_chain(tokens) {
    return tokens.map((token) => {
      let start_cut = 0;
      for (let i = 0; i < this.start; ++i) {
        if (token[i] === this.content) {
          start_cut = i + 1;
          continue;
        } else {
          break;
        }
      }
      let stop_cut = token.length;
      for (let i = 0; i < this.stop; ++i) {
        const index = token.length - i - 1;
        if (token[index] === this.content) {
          stop_cut = index;
          continue;
        } else {
          break;
        }
      }
      return token.slice(start_cut, stop_cut);
    });
  }
};
var Strip_default2 = Strip2;
var ByteFallback = class extends Decoder_default {
  constructor(config) {
    super(config);
    this.text_decoder = new TextDecoder();
  }
  decode_chain(tokens) {
    const new_tokens = [];
    let previous_byte_tokens = [];
    for (const token of tokens) {
      let bytes = null;
      if (token.length === 6 && token.startsWith("<0x") && token.endsWith(">")) {
        const byte = parseInt(token.slice(3, 5), 16);
        if (!isNaN(byte)) {
          bytes = byte;
        }
      }
      if (bytes !== null) {
        previous_byte_tokens.push(bytes);
      } else {
        if (previous_byte_tokens.length > 0) {
          const string = this.text_decoder.decode(
            Uint8Array.from(previous_byte_tokens)
          );
          new_tokens.push(string);
          previous_byte_tokens = [];
        }
        new_tokens.push(token);
      }
    }
    if (previous_byte_tokens.length > 0) {
      const string = this.text_decoder.decode(
        Uint8Array.from(previous_byte_tokens)
      );
      new_tokens.push(string);
      previous_byte_tokens = [];
    }
    return new_tokens;
  }
};
var ByteFallback_default = ByteFallback;
function create_decoder(config) {
  if (config === null) return null;
  switch (config.type) {
    case "ByteLevel":
      return new ByteLevel_default3(config);
    case "WordPiece":
      return new WordPiece_default2(config);
    case "Metaspace":
      return new Metaspace_default2(config);
    case "BPEDecoder":
      return new BPE_default2(config);
    case "CTC":
      return new CTC_default(config);
    case "Sequence":
      return new Sequence_default4(config);
    case "Replace":
      return new Replace_default3(config);
    case "Fuse":
      return new Fuse_default(config);
    case "Strip":
      return new Strip_default2(config);
    case "ByteFallback":
      return new ByteFallback_default(config);
    default:
      throw new Error(`Unknown Decoder type: ${config.type}`);
  }
}
var create_decoder_default = create_decoder;
var Tokenizer = class {
  constructor(tokenizer, config) {
    const tokenizer_error = validate_object(tokenizer, "Tokenizer", [
      "model",
      "decoder",
      "post_processor",
      "pre_tokenizer",
      "normalizer"
    ]);
    if (tokenizer_error) {
      throw new Error(tokenizer_error);
    }
    const config_error = validate_object(config, "Config");
    if (config_error) {
      throw new Error(config_error);
    }
    this.tokenizer = tokenizer;
    this.config = config;
    this.normalizer = create_normalizer_default(this.tokenizer.normalizer);
    this.pre_tokenizer = create_pre_tokenizer_default(this.tokenizer.pre_tokenizer);
    this.model = create_tokenizer_model_default(this.tokenizer.model, this.config);
    this.post_processor = create_post_processor_default(this.tokenizer.post_processor);
    this.decoder = create_decoder_default(this.tokenizer.decoder);
    this.special_tokens = [];
    this.all_special_ids = [];
    this.added_tokens = [];
    const unnormalized_contents = [];
    const normalized_contents = [];
    this.added_tokens_map = /* @__PURE__ */ new Map();
    for (const added_token of this.tokenizer.added_tokens) {
      const token = new AddedToken_default(added_token);
      this.added_tokens.push(token);
      this.model.tokens_to_ids.set(token.content, token.id);
      this.model.vocab[token.id] = token.content;
      if (token.special) {
        this.special_tokens.push(token.content);
        this.all_special_ids.push(token.id);
      }
      this.added_tokens_map.set(token.content, token);
      if (token.normalized && this.normalizer !== null) {
        const normalized_content = this.normalizer(token.content);
        normalized_contents.push(normalized_content);
        this.added_tokens_map.set(normalized_content, token);
      } else {
        unnormalized_contents.push(token.content);
      }
    }
    (this.config.additional_special_tokens ?? []).forEach((token) => {
      if (!this.special_tokens.includes(token)) this.special_tokens.push(token);
    });
    if (this.decoder) {
      this.decoder.added_tokens = this.added_tokens;
      this.decoder.end_of_word_suffix = this.model.end_of_word_suffix;
    }
    this.splitter_unnormalized = new DictionarySplitter_default(unnormalized_contents);
    this.splitter_normalized = new DictionarySplitter_default(normalized_contents);
    this.remove_space = this.config.remove_space;
    this.clean_up_tokenization_spaces = this.config.clean_up_tokenization_spaces ?? true;
    this.do_lowercase_and_remove_accent = this.config.do_lowercase_and_remove_accent ?? false;
  }
  // Implementation
  encode(text, {
    text_pair = null,
    add_special_tokens = true,
    return_token_type_ids = null
  } = {}) {
    const { tokens, token_type_ids } = this.tokenize_helper(text, {
      text_pair,
      add_special_tokens
    });
    const input_ids = tokens.map(
      (t) => this.added_tokens_map.get(t)?.id ?? this.model.tokens_to_ids.get(t) ?? this.model.unk_token_id
    );
    const result = {
      ids: input_ids,
      tokens,
      attention_mask: new Array(input_ids.length).fill(1)
    };
    if (return_token_type_ids && token_type_ids) {
      result.token_type_ids = token_type_ids;
    }
    return result;
  }
  decode(token_ids, options = {}) {
    if (!Array.isArray(token_ids) || token_ids.length === 0 || !is_integral_number(token_ids[0])) {
      throw Error("token_ids must be a non-empty array of integers.");
    }
    let tokens = token_ids.map(
      (i) => this.model.vocab[Number(i)] ?? this.model.unk_token
    );
    if (options.skip_special_tokens) {
      tokens = tokens.filter((x) => !this.special_tokens.includes(x));
    }
    let decoded = this.decoder ? this.decoder(tokens) : tokens.join(" ");
    if (this.decoder && this.decoder.end_of_word_suffix) {
      decoded = decoded.replaceAll(this.decoder.end_of_word_suffix, " ");
      if (options.skip_special_tokens) {
        decoded = decoded.trim();
      }
    }
    if (options.clean_up_tokenization_spaces ?? this.clean_up_tokenization_spaces) {
      decoded = clean_up_tokenization(decoded);
    }
    return decoded;
  }
  /**
   * Converts a string into a sequence of tokens.
   * @param text The sequence to be encoded.
   * @param options An optional object containing the following properties:
   * @returns The list of tokens.
   */
  tokenize(text, { text_pair = null, add_special_tokens = false } = {}) {
    return this.tokenize_helper(text, { text_pair, add_special_tokens }).tokens;
  }
  encode_text(text) {
    if (text === null) {
      return null;
    }
    const sections = this.splitter_unnormalized.split(text);
    sections.forEach((section, i) => {
      const added_token = this.added_tokens_map.get(section);
      if (added_token) {
        if (added_token.lstrip && i > 0) {
          sections[i - 1] = sections[i - 1].trimEnd();
        }
        if (added_token.rstrip && i < sections.length - 1) {
          sections[i + 1] = sections[i + 1].trimStart();
        }
      }
    });
    return sections.flatMap((processed_text, section_index) => {
      if (processed_text.length === 0) {
        return [];
      }
      if (this.added_tokens_map.has(processed_text)) {
        return [processed_text];
      }
      if (this.remove_space === true) {
        processed_text = processed_text.trim().split(/\s+/).join(" ");
      }
      if (this.do_lowercase_and_remove_accent) {
        processed_text = lowercase_and_remove_accents(processed_text);
      }
      if (this.normalizer !== null) {
        processed_text = this.normalizer(processed_text);
      }
      if (processed_text.length === 0) {
        return [];
      }
      const subsections = this.splitter_normalized.split(processed_text);
      subsections.forEach((subsection, j) => {
        const added_token = this.added_tokens_map.get(subsection);
        if (added_token) {
          if (added_token.lstrip && j > 0) {
            subsections[j - 1] = subsections[j - 1].trimEnd();
          }
          if (added_token.rstrip && j < subsections.length - 1) {
            subsections[j + 1] = subsections[j + 1].trimStart();
          }
        }
      });
      return subsections.flatMap((subsection) => {
        if (subsection.length === 0) {
          return [];
        }
        if (this.added_tokens_map.has(subsection)) {
          return [subsection];
        }
        const section_tokens = this.pre_tokenizer !== null ? this.pre_tokenizer(subsection, {
          section_index
        }) : [subsection];
        return this.model(section_tokens);
      });
    });
  }
  tokenize_helper(text, { text_pair = null, add_special_tokens = true }) {
    const tokens1 = this.encode_text(text);
    const tokens2 = this.encode_text(text_pair || null);
    return this.post_processor ? this.post_processor(tokens1, tokens2, add_special_tokens) : { tokens: merge_arrays(tokens1 ?? [], tokens2 ?? []) };
  }
  /**
   * Converts a token string to its corresponding token ID.
   * @param token The token string to convert.
   * @returns The token ID, or undefined if the token is not in the vocabulary.
   */
  token_to_id(token) {
    return this.model.tokens_to_ids.get(token);
  }
  /**
   * Converts a token ID to its corresponding token string.
   * @param id The token ID to convert.
   * @returns The token string, or undefined if the ID is not in the vocabulary.
   */
  id_to_token(id) {
    return this.model.vocab[id];
  }
  /**
   * Returns a mapping of token IDs to AddedToken objects for all added tokens.
   * @returns A Map where keys are token IDs and values are AddedToken objects.
   */
  get_added_tokens_decoder() {
    const decoder = /* @__PURE__ */ new Map();
    for (const token of this.added_tokens) {
      decoder.set(token.id, token);
    }
    return decoder;
  }
  /**
   * Get the underlying vocabulary
   * @param with_added_tokens Whether to include the added tokens
   * @returns The vocabulary
   */
  get_vocab(with_added_tokens = true) {
    const vocab = /* @__PURE__ */ new Map();
    for (let i = 0; i < this.model.vocab.length; ++i) {
      const token = this.model.vocab[i];
      if (with_added_tokens || !this.added_tokens_map.has(token)) {
        vocab.set(token, i);
      }
    }
    return vocab;
  }
};
var Tokenizer_default = Tokenizer;

// src/tokenizer.ts
function parseJson(bytes, path) {
  try {
    const value = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    );
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new TypeError("root must be an object");
    }
    return value;
  } catch (error) {
    throw new Error(
      `Could not parse ${path}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}
function toBigInt(values) {
  const result = new BigInt64Array(values.length);
  for (let index = 0; index < values.length; index += 1) {
    result[index] = BigInt(values[index]);
  }
  return result;
}
function truncateWithFinalSpecialToken(values, maxLength) {
  if (values.length <= maxLength) {
    return [...values];
  }
  if (maxLength === 1) {
    return [values[values.length - 1]];
  }
  return [...values.slice(0, maxLength - 1), values[values.length - 1]];
}
var LocalTokenizer = class _LocalTokenizer {
  #tokenizer;
  #maxLength;
  constructor(tokenizer, maxLength) {
    this.#tokenizer = tokenizer;
    this.#maxLength = maxLength;
  }
  static async create(assets) {
    const { directory, max_length: maxLength } = assets.manifest.tokenizer;
    const tokenizerJsonPath = `${directory}/tokenizer.json`;
    const tokenizerConfigPath = `${directory}/tokenizer_config.json`;
    try {
      const [tokenizerJson, tokenizerConfig] = await Promise.all([
        assets.read(tokenizerJsonPath),
        assets.read(tokenizerConfigPath)
      ]);
      return new _LocalTokenizer(
        new Tokenizer_default(
          parseJson(tokenizerJson, tokenizerJsonPath),
          parseJson(tokenizerConfig, tokenizerConfigPath)
        ),
        maxLength
      );
    } finally {
      for (const path of Object.keys(assets.manifest.files)) {
        if (path.startsWith(`${directory}/`)) {
          assets.release(path);
        }
      }
    }
  }
  async encode(prompt) {
    const encoded = this.#tokenizer.encode(prompt, {
      add_special_tokens: true,
      return_token_type_ids: true
    });
    const inputIds = truncateWithFinalSpecialToken(
      encoded.ids,
      this.#maxLength
    );
    const attentionMask = truncateWithFinalSpecialToken(
      encoded.attention_mask,
      this.#maxLength
    );
    const tokenTypeIds = truncateWithFinalSpecialToken(
      encoded.token_type_ids ?? new Array(encoded.ids.length).fill(0),
      this.#maxLength
    );
    if (inputIds.length === 0 || inputIds.length > this.#maxLength || attentionMask.length !== inputIds.length || tokenTypeIds.length !== inputIds.length) {
      throw new RangeError("Tokenizer produced invalid sequence dimensions");
    }
    return {
      inputIds: toBigInt(inputIds),
      attentionMask: toBigInt(attentionMask),
      tokenTypeIds: toBigInt(tokenTypeIds),
      sequenceLength: inputIds.length
    };
  }
  async dispose() {
  }
};

// src/windows.ts
function assertHistory(history, dimensions) {
  if (history === void 0) {
    return 0;
  }
  if (history.length % dimensions.hybrid_dim !== 0) {
    throw new RangeError("History length is not divisible by hybrid_dim");
  }
  const tokens = history.length / dimensions.hybrid_dim;
  if (tokens > dimensions.history_tokens) {
    throw new RangeError(
      `Continuation history cannot exceed ${dimensions.history_tokens} tokens`
    );
  }
  return tokens;
}
function createArWindow(dimensions, random, history) {
  const historyTokens = assertHistory(history, dimensions);
  const historyFrames = historyTokens * dimensions.num_frames_per_token;
  const generationTokens = dimensions.generation_tokens;
  const generationFrames = dimensions.generation_frames;
  const generationTokenOffset = historyTokens;
  if (generationTokenOffset + generationTokens > dimensions.max_tokens) {
    throw new RangeError("History and generation do not fit in the AR window");
  }
  const x = new Float32Array(dimensions.max_tokens * dimensions.hybrid_dim);
  if (history !== void 0) {
    x.set(history);
  }
  const noiseStart = generationTokenOffset * dimensions.hybrid_dim;
  const noiseEnd = (generationTokenOffset + generationTokens) * dimensions.hybrid_dim;
  random.fillNormal(x, noiseStart, noiseEnd);
  const historyMask = new Float32Array(dimensions.max_frames);
  const generationMask = new Float32Array(dimensions.max_frames);
  const historyTokenMask = new Float32Array(dimensions.max_tokens);
  const generationTokenMask = new Float32Array(dimensions.max_tokens);
  historyMask.fill(1, 0, historyFrames);
  generationMask.fill(1, historyFrames, historyFrames + generationFrames);
  historyTokenMask.fill(1, 0, historyTokens);
  generationTokenMask.fill(
    1,
    generationTokenOffset,
    generationTokenOffset + generationTokens
  );
  return {
    x,
    historyMask,
    generationMask,
    historyTokenMask,
    generationTokenMask,
    historyFrames,
    generationFrames,
    historyTokens,
    generationTokens,
    generationTokenOffset
  };
}
function createMotionPadMask(dimensions, validTokens) {
  if (!Number.isSafeInteger(validTokens) || validTokens <= 0 || validTokens > dimensions.max_tokens) {
    throw new RangeError("Invalid valid-token count");
  }
  const result = new Float32Array(dimensions.max_frames);
  result.fill(1, 0, validTokens * dimensions.num_frames_per_token);
  return result;
}
function roundTiesToEven(value) {
  if (!Number.isFinite(value)) {
    return value;
  }
  const floor = Math.floor(value);
  const fraction = value - floor;
  if (fraction < 0.5) {
    return floor;
  }
  if (fraction > 0.5) {
    return floor + 1;
  }
  return floor % 2 === 0 ? floor : floor + 1;
}
function recenterAndRequantize(hybrid, validTokens, dimensions, recenter, quantization, globalTranslation, nextHistoryStartToken) {
  if (hybrid.length !== dimensions.max_tokens * dimensions.hybrid_dim) {
    throw new RangeError("Hybrid window has the wrong element count");
  }
  if (!Number.isSafeInteger(validTokens) || validTokens <= 0 || validTokens > dimensions.max_tokens || !Number.isSafeInteger(nextHistoryStartToken) || nextHistoryStartToken < 0 || nextHistoryStartToken >= validTokens) {
    throw new RangeError("Invalid recenter window bounds");
  }
  if (globalTranslation.length !== 3) {
    throw new RangeError("Global translation must contain three values");
  }
  const {
    hybrid_dim: hybridDim,
    nframe_root_dim: rootTokenDim,
    root_features_per_frame: rootFrameDim,
    num_frames_per_token: framesPerToken
  } = dimensions;
  const validFrames = validTokens * framesPerToken;
  const [positionX, positionY, positionZ] = recenter.position_indices;
  const [headingCos, headingSin] = recenter.heading_indices;
  const rootOffset = (frame, feature) => {
    const token = Math.floor(frame / framesPerToken);
    const frameInToken = frame % framesPerToken;
    return token * hybridDim + frameInToken * rootFrameDim + feature;
  };
  const rawRoot = (frame, feature) => {
    const normalized = hybrid[rootOffset(frame, feature)];
    return normalized * recenter.root_std[feature] + recenter.root_mean[feature];
  };
  const centerFrame = validFrames - 1;
  const center = new Float32Array([
    rawRoot(centerFrame, positionX),
    0,
    rawRoot(centerFrame, positionZ)
  ]);
  for (let frame = 0; frame < validFrames; frame += 1) {
    for (const [feature, centerValue] of [
      [positionX, center[0]],
      [positionZ, center[2]]
    ]) {
      const translated = rawRoot(frame, feature) - centerValue;
      hybrid[rootOffset(frame, feature)] = Math.fround(
        (translated - recenter.root_mean[feature]) / recenter.root_std[feature]
      );
    }
  }
  const latentOffset = rootTokenDim;
  for (let token = 0; token < validTokens; token += 1) {
    const tokenOffset = token * hybridDim;
    for (let feature = 0; feature < dimensions.latent_dim; feature += 1) {
      const index = tokenOffset + latentOffset + feature;
      const raw = hybrid[index] * quantization.std[feature] + quantization.mean[feature];
      const halfWidth = Math.floor(quantization.levels[feature] / 2);
      const clamped = Math.max(-1, Math.min(1, raw));
      const discrete = roundTiesToEven(clamped * halfWidth) / halfWidth;
      hybrid[index] = Math.fround(
        (discrete - quantization.mean[feature]) / quantization.std[feature]
      );
    }
  }
  const firstHistoryFrame = nextHistoryStartToken * framesPerToken;
  const rawCos = rawRoot(firstHistoryFrame, headingCos);
  const rawSin = rawRoot(firstHistoryFrame, headingSin);
  return {
    globalTranslation: new Float32Array([
      Math.fround(globalTranslation[0] + center[0]),
      Math.fround(globalTranslation[1] + center[1]),
      Math.fround(globalTranslation[2] + center[2])
    ]),
    firstHeadingAngle: Math.atan2(rawSin, rawCos)
  };
}

// src/engine.ts
var RuntimeCancelledError = class extends Error {
  constructor(message = "Generation cancelled") {
    super(message);
    this.name = "AbortError";
  }
};
function now() {
  return globalThis.performance?.now() ?? Date.now();
}
function throwIfCancelled(signal) {
  if (signal?.aborted) {
    throw new RuntimeCancelledError();
  }
}
function tensorFrom(outputs, name, expectedLength) {
  const value = outputs[name];
  if (!(value instanceof ort.Tensor)) {
    throw new TypeError(`ONNX graph did not return tensor ${JSON.stringify(name)}`);
  }
  if (expectedLength !== void 0 && value.size !== expectedLength) {
    throw new RangeError(
      `ONNX output ${name} has ${value.size} elements; expected ${expectedLength}`
    );
  }
  return value;
}
function floatData(tensor, name) {
  if (!(tensor.data instanceof Float32Array)) {
    throw new TypeError(`ONNX output ${name} must have float32 data`);
  }
  return tensor.data;
}
function boolData(tensor, name) {
  const data = tensor.data;
  if (!ArrayBuffer.isView(data) && !Array.isArray(data)) {
    throw new TypeError(`ONNX output ${name} must contain boolean data`);
  }
  const values = data;
  const result = new Uint8Array(values.length);
  for (let index = 0; index < values.length; index += 1) {
    result[index] = values[index] ? 1 : 0;
  }
  return result;
}
function int64Scalar(value) {
  return new ort.Tensor("int64", BigInt64Array.of(BigInt(value)), [1]);
}
function floatScalar(value) {
  return new ort.Tensor("float32", Float32Array.of(Math.fround(value)), [1]);
}
function finiteCfgWeight(value, fallback, name) {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved) || resolved < 0 || resolved > 100) {
    throw new RangeError(`${name} must be finite and between 0 and 100`);
  }
  return resolved;
}
function finiteTransform(translation, heading) {
  const resolved = translation ?? [0, 0, 0];
  if (resolved.length !== 3 || resolved.some((value) => !Number.isFinite(value)) || heading !== void 0 && !Number.isFinite(heading)) {
    throw new TypeError("Initial root transform must contain finite values");
  }
  const roundedTranslation = [
    Math.fround(resolved[0]),
    Math.fround(resolved[1]),
    Math.fround(resolved[2])
  ];
  if (roundedTranslation.some((value) => !Number.isFinite(value))) {
    throw new RangeError(
      "Initial root translation must be representable as float32"
    );
  }
  const normalizedHeading = heading === void 0 ? 0 : Math.atan2(Math.sin(heading), Math.cos(heading));
  return {
    translation: roundedTranslation,
    heading: normalizedHeading
  };
}
function resolveFrameCount(manifest, options) {
  const hasFrames = options.durationFrames !== void 0;
  const hasSeconds = options.durationSeconds !== void 0;
  if (hasFrames === hasSeconds) {
    throw new TypeError("Exactly one of durationFrames or durationSeconds is required");
  }
  const frames = hasFrames ? options.durationFrames : Math.round(options.durationSeconds * manifest.dimensions.fps);
  if (!Number.isSafeInteger(frames) || frames < manifest.generation.min_frames || frames > manifest.generation.max_frames) {
    throw new RangeError(
      `Requested duration must be ${manifest.generation.min_frames}\u2013${manifest.generation.max_frames} frames`
    );
  }
  return frames;
}
function sliceFrames(source, sourceFrame, frameCount, stride) {
  return source.slice(sourceFrame * stride, (sourceFrame + frameCount) * stride);
}
function sliceBoolFrames(source, sourceFrame, frameCount, stride) {
  return source.slice(sourceFrame * stride, (sourceFrame + frameCount) * stride);
}
function concatFloat(chunks) {
  const result = new Float32Array(
    chunks.reduce((total, chunk) => total + chunk.length, 0)
  );
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
function concatBytes(chunks) {
  const result = new Uint8Array(
    chunks.reduce((total, chunk) => total + chunk.length, 0)
  );
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
function optionalFloatOutput(outputs, name, expectedLength) {
  return name === void 0 ? void 0 : floatData(tensorFrom(outputs, name, expectedLength), name);
}
function optionalBoolOutput(outputs, name, expectedLength) {
  if (name === void 0) {
    return void 0;
  }
  const tensor = tensorFrom(outputs, name, expectedLength);
  return boolData(tensor, name);
}
function buildGlobalHybridTokens(decodedMotion, decoderHybrid, generatedFrameOffset, generationTokenOffset, tokenCount, dimensions) {
  const result = new Float32Array(tokenCount * dimensions.hybrid_dim);
  for (let token = 0; token < tokenCount; token += 1) {
    const destinationToken = token * dimensions.hybrid_dim;
    const sourceToken = (generationTokenOffset + token) * dimensions.hybrid_dim;
    for (let frameInToken = 0; frameInToken < dimensions.num_frames_per_token; frameInToken += 1) {
      const sourceFrame = generatedFrameOffset + token * dimensions.num_frames_per_token + frameInToken;
      const destinationRoot = destinationToken + frameInToken * dimensions.root_features_per_frame;
      const sourceMotion = sourceFrame * dimensions.motion_dim;
      result.set(
        decodedMotion.subarray(
          sourceMotion,
          sourceMotion + dimensions.root_features_per_frame
        ),
        destinationRoot
      );
    }
    result.set(
      decoderHybrid.subarray(
        sourceToken + dimensions.nframe_root_dim,
        sourceToken + dimensions.hybrid_dim
      ),
      destinationToken + dimensions.nframe_root_dim
    );
  }
  return result;
}
var BrowserArdyGenerationSession = class {
  manifest;
  #tokenizer;
  #sessions;
  #random;
  #globalHybrid = new Float32Array();
  #frameCount = 0;
  #initialTranslation;
  #initialHeading;
  constructor(manifest, tokenizer, sessions, options) {
    const transform = finiteTransform(
      options.initialTranslation,
      options.initialHeading
    );
    this.manifest = manifest;
    this.#tokenizer = tokenizer;
    this.#sessions = sessions;
    this.#random = new PortableRandom(options.seed);
    this.#initialTranslation = transform.translation;
    this.#initialHeading = transform.heading;
  }
  get frameCount() {
    return this.#frameCount;
  }
  get seed() {
    return this.#random.seed;
  }
  reset(options) {
    const transform = finiteTransform(
      options.initialTranslation,
      options.initialHeading
    );
    this.#random = new PortableRandom(options.seed);
    this.#globalHybrid = new Float32Array();
    this.#frameCount = 0;
    this.#initialTranslation = transform.translation;
    this.#initialHeading = transform.heading;
  }
  /**
   * Crop to the nearest complete four-frame token at or before `frame`.
   * The returned value is the actual branch frame and is safe for continuation.
   */
  branch(frame) {
    if (!Number.isSafeInteger(frame) || frame < 0 || frame > this.#frameCount) {
      throw new RangeError("Branch frame is outside the generated session");
    }
    const { num_frames_per_token: framesPerToken, hybrid_dim: hybridDim } = this.manifest.dimensions;
    const tokenCount = Math.floor(frame / framesPerToken);
    this.#globalHybrid = this.#globalHybrid.slice(0, tokenCount * hybridDim);
    this.#frameCount = tokenCount * framesPerToken;
    return this.#frameCount;
  }
  continuation() {
    return {
      frameCount: this.#frameCount,
      hybridTokens: this.#globalHybrid.slice(),
      hybridDim: this.manifest.dimensions.hybrid_dim,
      random: this.#random.snapshot(),
      initialTranslation: [...this.#initialTranslation],
      initialHeading: this.#initialHeading
    };
  }
  restore(state) {
    const { dimensions } = this.manifest;
    const transform = finiteTransform(
      state.initialTranslation,
      state.initialHeading
    );
    const tokenCount = state.hybridTokens.length / dimensions.hybrid_dim;
    const expectedTokenCount = Math.ceil(
      state.frameCount / dimensions.num_frames_per_token
    );
    if (state.hybridDim !== dimensions.hybrid_dim || state.hybridTokens.length % dimensions.hybrid_dim !== 0 || !Number.isSafeInteger(state.frameCount) || state.frameCount < 0 || tokenCount !== expectedTokenCount) {
      throw new RangeError("Continuation state does not match this model");
    }
    for (const value of state.hybridTokens) {
      if (!Number.isFinite(value)) {
        throw new TypeError("Continuation contains non-finite hybrid tokens");
      }
    }
    this.#random = new PortableRandom(state.random.seed);
    this.#random.restore(state.random);
    this.#globalHybrid = state.hybridTokens.slice();
    this.#frameCount = state.frameCount;
    this.#initialTranslation = transform.translation;
    this.#initialHeading = transform.heading;
  }
  #prepareHistory(requestedFrames) {
    const { dimensions, recenter } = this.manifest;
    const framesPerToken = dimensions.num_frames_per_token;
    const availableTokens = Math.min(
      Math.floor(this.#frameCount / framesPerToken),
      this.#globalHybrid.length / dimensions.hybrid_dim
    );
    const requestedTokens = Math.min(
      dimensions.history_tokens,
      Math.floor(requestedFrames / framesPerToken),
      availableTokens
    );
    if (requestedTokens === 0) {
      if (availableTokens > 0) {
        const lastFrame2 = availableTokens * framesPerToken - 1;
        const token = Math.floor(lastFrame2 / framesPerToken);
        const frameInToken = lastFrame2 % framesPerToken;
        const offset = token * dimensions.hybrid_dim + frameInToken * dimensions.root_features_per_frame;
        const rawRoot2 = (feature) => this.#globalHybrid[offset + feature] * recenter.root_std[feature] + recenter.root_mean[feature];
        const [positionX2, , positionZ2] = recenter.position_indices;
        const [headingCos2, headingSin2] = recenter.heading_indices;
        return {
          historyTokens: 0,
          historyFrames: 0,
          windowStartFrame: this.#frameCount,
          globalTranslation: new Float32Array([
            rawRoot2(positionX2),
            this.#initialTranslation[1],
            rawRoot2(positionZ2)
          ]),
          firstHeadingAngle: Math.atan2(
            rawRoot2(headingSin2),
            rawRoot2(headingCos2)
          )
        };
      }
      return {
        historyTokens: 0,
        historyFrames: 0,
        windowStartFrame: this.#frameCount,
        globalTranslation: new Float32Array(this.#initialTranslation),
        firstHeadingAngle: this.#initialHeading
      };
    }
    const firstToken = availableTokens - requestedTokens;
    const history = this.#globalHybrid.slice(
      firstToken * dimensions.hybrid_dim,
      availableTokens * dimensions.hybrid_dim
    );
    const rootOffset = (frame, feature) => {
      const token = Math.floor(frame / framesPerToken);
      const frameInToken = frame % framesPerToken;
      return token * dimensions.hybrid_dim + frameInToken * dimensions.root_features_per_frame + feature;
    };
    const rawRoot = (frame, feature) => history[rootOffset(frame, feature)] * recenter.root_std[feature] + recenter.root_mean[feature];
    const historyFrames = requestedTokens * framesPerToken;
    const lastFrame = historyFrames - 1;
    const [positionX, positionY, positionZ] = recenter.position_indices;
    const [headingCos, headingSin] = recenter.heading_indices;
    const centerX = rawRoot(lastFrame, positionX);
    const centerZ = rawRoot(lastFrame, positionZ);
    const firstCos = rawRoot(0, headingCos);
    const firstSin = rawRoot(0, headingSin);
    for (let frame = 0; frame < historyFrames; frame += 1) {
      for (const [feature, center] of [
        [positionX, centerX],
        // ARDY's native recentering only removes x/z because its external
        // translation is constrained to y=0. The browser contract permits an
        // external y offset, so remove that offset from stored world-space
        // history before feeding the model. The decoder adds it back once.
        [positionY, this.#initialTranslation[1]],
        [positionZ, centerZ]
      ]) {
        const translated = rawRoot(frame, feature) - center;
        history[rootOffset(frame, feature)] = Math.fround(
          (translated - recenter.root_mean[feature]) / recenter.root_std[feature]
        );
      }
    }
    return {
      history,
      historyTokens: requestedTokens,
      historyFrames,
      windowStartFrame: this.#frameCount - historyFrames,
      // The decoder applies this world transform after model-local history has
      // been reconstructed above.
      globalTranslation: new Float32Array([
        centerX,
        this.#initialTranslation[1],
        centerZ
      ]),
      firstHeadingAngle: Math.atan2(firstSin, firstCos)
    };
  }
  async #encodeText(prompt, signal, onProgress) {
    throwIfCancelled(signal);
    onProgress?.({ stage: "encoding-text", completed: 0, total: 1 });
    const started = now();
    const encoded = await this.#tokenizer.encode(prompt);
    throwIfCancelled(signal);
    const inputs = this.manifest.graphs.text_encoder.inputs;
    const outputs = await this.#sessions.textEncoder.run({
      [inputs.inputIds]: new ort.Tensor(
        "int64",
        encoded.inputIds,
        [1, encoded.sequenceLength]
      ),
      [inputs.attentionMask]: new ort.Tensor(
        "int64",
        encoded.attentionMask,
        [1, encoded.sequenceLength]
      ),
      [inputs.tokenTypeIds]: new ort.Tensor(
        "int64",
        encoded.tokenTypeIds,
        [1, encoded.sequenceLength]
      )
    });
    throwIfCancelled(signal);
    const name = this.manifest.graphs.text_encoder.outputs.textConditions;
    const tensor = tensorFrom(
      outputs,
      name,
      this.manifest.dimensions.text_condition_dim
    );
    onProgress?.({ stage: "encoding-text", completed: 1, total: 1 });
    return { tensor, elapsed: now() - started };
  }
  async #denoise(window, textConditions, prepared, cfgWeight, signal, onProgress, progressOffset, progressTotal) {
    const { dimensions, diffusion, graphs } = this.manifest;
    const generationStart = window.generationTokenOffset * dimensions.hybrid_dim;
    const generationEnd = (window.generationTokenOffset + window.generationTokens) * dimensions.hybrid_dim;
    const timestepData = BigInt64Array.of(0n);
    const inputs = graphs.denoiser.inputs;
    const feeds = {
      [inputs.cfgWeight]: floatScalar(cfgWeight),
      [inputs.x]: new ort.Tensor(
        "float32",
        window.x,
        [1, dimensions.max_tokens, dimensions.hybrid_dim]
      ),
      [inputs.historyLength]: int64Scalar(window.historyFrames),
      [inputs.generationLength]: int64Scalar(window.generationFrames),
      [inputs.historyMask]: new ort.Tensor(
        "float32",
        window.historyMask,
        [1, dimensions.max_frames]
      ),
      [inputs.generationMask]: new ort.Tensor(
        "float32",
        window.generationMask,
        [1, dimensions.max_frames]
      ),
      [inputs.historyTokenMask]: new ort.Tensor(
        "float32",
        window.historyTokenMask,
        [1, dimensions.max_tokens]
      ),
      [inputs.generationTokenMask]: new ort.Tensor(
        "float32",
        window.generationTokenMask,
        [1, dimensions.max_tokens]
      ),
      [inputs.textConditions]: textConditions,
      [inputs.timestep]: new ort.Tensor("int64", timestepData, [1]),
      [inputs.firstHeadingAngle]: floatScalar(prepared.firstHeadingAngle)
    };
    const predictionName = graphs.denoiser.outputs.predX0;
    let elapsed = 0;
    for (let inferenceIndex = 0; inferenceIndex < diffusion.timesteps.length; inferenceIndex += 1) {
      throwIfCancelled(signal);
      const step = ddimStepForIndex(
        diffusion.timesteps,
        diffusion.alphas_cumprod,
        diffusion.alphas_cumprod_prev,
        inferenceIndex
      );
      timestepData[0] = BigInt(step.timestep);
      const started = now();
      const outputs = await this.#sessions.denoiser.run(feeds);
      throwIfCancelled(signal);
      const prediction = floatData(
        tensorFrom(outputs, predictionName, window.x.length),
        predictionName
      );
      applyDdimStepInPlace(
        window.x,
        prediction,
        step,
        generationStart,
        generationEnd
      );
      elapsed += now() - started;
      onProgress?.({
        stage: "denoising",
        completed: progressOffset + inferenceIndex + 1,
        total: progressTotal,
        message: "text window"
      });
    }
    return elapsed;
  }
  async #decode(decoderHybrid, validTokens, globalTranslation, signal) {
    const { dimensions, graphs } = this.manifest;
    const inputs = graphs.decoder.inputs;
    const outputs = await this.#sessions.decoder.run({
      [inputs.hybridTokens]: new ort.Tensor(
        "float32",
        decoderHybrid,
        [1, dimensions.max_tokens, dimensions.hybrid_dim]
      ),
      [inputs.motionPadMask]: new ort.Tensor(
        "float32",
        createMotionPadMask(dimensions, validTokens),
        [1, dimensions.max_frames]
      ),
      [inputs.globalTranslation]: new ort.Tensor(
        "float32",
        globalTranslation,
        [1, 3]
      )
    });
    throwIfCancelled(signal);
    const names = graphs.decoder.outputs;
    const frameCount = dimensions.max_frames;
    const jointCount = dimensions.num_joints;
    return {
      motion: floatData(
        tensorFrom(
          outputs,
          names.normalizedMotion,
          frameCount * dimensions.motion_dim
        ),
        names.normalizedMotion
      ),
      joints: floatData(
        tensorFrom(
          outputs,
          names.posedJoints,
          frameCount * jointCount * 3
        ),
        names.posedJoints
      ),
      localRotations: optionalFloatOutput(
        outputs,
        names.localRotations,
        frameCount * jointCount * 9
      ),
      globalRotations: optionalFloatOutput(
        outputs,
        names.globalRotations,
        frameCount * jointCount * 9
      ),
      rootPositions: optionalFloatOutput(
        outputs,
        names.rootPositions,
        frameCount * 3
      ),
      footContacts: optionalBoolOutput(
        outputs,
        names.footContacts,
        frameCount * 4
      ),
      globalRootHeading: optionalFloatOutput(
        outputs,
        names.globalRootHeading,
        frameCount * 2
      )
    };
  }
  async generate(options) {
    if (options.prompt.trim().length === 0) {
      throw new TypeError("Prompt must not be empty");
    }
    const { dimensions, generation } = this.manifest;
    if (!Number.isSafeInteger(options.durationFrames) || options.durationFrames <= 0 || options.durationFrames > generation.max_frames) {
      throw new RangeError(
        `Session generation must be 1\u2013${generation.max_frames} frames`
      );
    }
    const cfgWeight = finiteCfgWeight(
      options.cfgWeight,
      generation.default_cfg_weight,
      "CFG weight"
    );
    const requestedHistoryFrames = options.historyFrames ?? dimensions.history_frames;
    if (!Number.isSafeInteger(requestedHistoryFrames) || requestedHistoryFrames < 0 || requestedHistoryFrames > dimensions.history_frames) {
      throw new RangeError("History frame count is invalid");
    }
    if (this.#frameCount % dimensions.num_frames_per_token !== 0) {
      this.branch(this.#frameCount);
    }
    const totalStart = now();
    const startFrame = this.#frameCount;
    const windowCount = Math.ceil(
      options.durationFrames / dimensions.generation_frames
    );
    const encoded = await this.#encodeText(
      options.prompt,
      options.signal,
      options.onProgress
    );
    const chunks = [];
    let writtenFrames = 0;
    let denoisingMs = 0;
    let decodingMs = 0;
    for (let windowIndex = 0; windowIndex < windowCount; windowIndex += 1) {
      throwIfCancelled(options.signal);
      const prepared = this.#prepareHistory(requestedHistoryFrames);
      const window = createArWindow(
        dimensions,
        this.#random,
        prepared.history
      );
      denoisingMs += await this.#denoise(
        window,
        encoded.tensor,
        prepared,
        cfgWeight,
        options.signal,
        options.onProgress,
        windowIndex * this.manifest.diffusion.timesteps.length,
        windowCount * this.manifest.diffusion.timesteps.length
      );
      const validTokens = window.historyTokens + window.generationTokens;
      const decoderHybrid = new Float32Array(
        dimensions.max_tokens * dimensions.hybrid_dim
      );
      decoderHybrid.set(
        window.x.subarray(0, validTokens * dimensions.hybrid_dim)
      );
      const nextHistoryStart = Math.max(
        0,
        validTokens - dimensions.history_tokens
      );
      const recentered = recenterAndRequantize(
        decoderHybrid,
        validTokens,
        dimensions,
        this.manifest.recenter,
        this.manifest.latent_quantization,
        prepared.globalTranslation,
        nextHistoryStart
      );
      const decodeStart = now();
      const decoded = await this.#decode(
        decoderHybrid,
        validTokens,
        recentered.globalTranslation,
        options.signal
      );
      const thisDecodingMs = now() - decodeStart;
      decodingMs += thisDecodingMs;
      const framesToCopy = Math.min(
        dimensions.generation_frames,
        options.durationFrames - writtenFrames
      );
      const generatedFrameOffset = window.historyFrames;
      const generatedTokens = Math.ceil(
        framesToCopy / dimensions.num_frames_per_token
      );
      const hybridTokens = buildGlobalHybridTokens(
        decoded.motion,
        decoderHybrid,
        generatedFrameOffset,
        window.generationTokenOffset,
        generatedTokens,
        dimensions
      );
      const oldLength = this.#globalHybrid.length;
      const combined = new Float32Array(oldLength + hybridTokens.length);
      combined.set(this.#globalHybrid);
      combined.set(hybridTokens, oldLength);
      this.#globalHybrid = combined;
      const jointStride = dimensions.num_joints * 3;
      const rotationStride = dimensions.num_joints * 9;
      const chunkStartFrame = this.#frameCount;
      const chunk = {
        seed: this.#random.seed,
        prompt: options.prompt,
        fps: dimensions.fps,
        startFrame: chunkStartFrame,
        frameCount: framesToCopy,
        motion: sliceFrames(
          decoded.motion,
          generatedFrameOffset,
          framesToCopy,
          dimensions.motion_dim
        ),
        motionShape: [1, framesToCopy, dimensions.motion_dim],
        joints: sliceFrames(
          decoded.joints,
          generatedFrameOffset,
          framesToCopy,
          jointStride
        ),
        jointsShape: [1, framesToCopy, dimensions.num_joints, 3],
        hybridTokens: hybridTokens.slice(),
        hybridShape: [generatedTokens, dimensions.hybrid_dim],
        timingsMs: {
          total: 0,
          text: windowIndex === 0 ? encoded.elapsed : 0,
          denoising: denoisingMs,
          decoding: thisDecodingMs
        }
      };
      if (decoded.localRotations !== void 0) {
        chunk.localRotations = sliceFrames(
          decoded.localRotations,
          generatedFrameOffset,
          framesToCopy,
          rotationStride
        );
        chunk.localRotationsShape = [
          1,
          framesToCopy,
          dimensions.num_joints,
          3,
          3
        ];
      }
      if (decoded.globalRotations !== void 0) {
        chunk.globalRotations = sliceFrames(
          decoded.globalRotations,
          generatedFrameOffset,
          framesToCopy,
          rotationStride
        );
        chunk.globalRotationsShape = [
          1,
          framesToCopy,
          dimensions.num_joints,
          3,
          3
        ];
      }
      if (decoded.rootPositions !== void 0) {
        chunk.rootPositions = sliceFrames(
          decoded.rootPositions,
          generatedFrameOffset,
          framesToCopy,
          3
        );
        chunk.rootPositionsShape = [1, framesToCopy, 3];
      }
      if (decoded.footContacts !== void 0) {
        chunk.footContacts = sliceBoolFrames(
          decoded.footContacts,
          generatedFrameOffset,
          framesToCopy,
          4
        );
        chunk.footContactsShape = [1, framesToCopy, 4];
      }
      if (decoded.globalRootHeading !== void 0) {
        chunk.globalRootHeading = sliceFrames(
          decoded.globalRootHeading,
          generatedFrameOffset,
          framesToCopy,
          2
        );
        chunk.globalRootHeadingShape = [1, framesToCopy, 2];
      }
      this.#frameCount += framesToCopy;
      writtenFrames += framesToCopy;
      chunk.timingsMs.total = now() - totalStart;
      chunks.push(chunk);
      await options.onChunk?.(chunk);
      options.onProgress?.({
        stage: "decoding",
        completed: windowIndex + 1,
        total: windowCount,
        message: `${this.#frameCount} frames`
      });
    }
    const motion = concatFloat(chunks.map((chunk) => chunk.motion));
    const joints = concatFloat(chunks.map((chunk) => chunk.joints));
    const localRotationChunks = chunks.flatMap(
      (chunk) => chunk.localRotations === void 0 ? [] : [chunk.localRotations]
    );
    const globalRotationChunks = chunks.flatMap(
      (chunk) => chunk.globalRotations === void 0 ? [] : [chunk.globalRotations]
    );
    const rootChunks = chunks.flatMap(
      (chunk) => chunk.rootPositions === void 0 ? [] : [chunk.rootPositions]
    );
    const contactChunks = chunks.flatMap(
      (chunk) => chunk.footContacts === void 0 ? [] : [chunk.footContacts]
    );
    const headingChunks = chunks.flatMap(
      (chunk) => chunk.globalRootHeading === void 0 ? [] : [chunk.globalRootHeading]
    );
    const result = {
      seed: this.#random.seed,
      prompt: options.prompt,
      fps: dimensions.fps,
      startFrame,
      frameCount: writtenFrames,
      chunks: chunks.length,
      motion,
      motionShape: [1, writtenFrames, dimensions.motion_dim],
      joints,
      jointsShape: [1, writtenFrames, dimensions.num_joints, 3],
      continuation: this.continuation(),
      timingsMs: {
        total: now() - totalStart,
        text: encoded.elapsed,
        denoising: denoisingMs,
        decoding: decodingMs
      }
    };
    if (localRotationChunks.length === chunks.length) {
      result.localRotations = concatFloat(localRotationChunks);
      result.localRotationsShape = [
        1,
        writtenFrames,
        dimensions.num_joints,
        3,
        3
      ];
    }
    if (globalRotationChunks.length === chunks.length) {
      result.globalRotations = concatFloat(globalRotationChunks);
      result.globalRotationsShape = [
        1,
        writtenFrames,
        dimensions.num_joints,
        3,
        3
      ];
    }
    if (rootChunks.length === chunks.length) {
      result.rootPositions = concatFloat(rootChunks);
      result.rootPositionsShape = [1, writtenFrames, 3];
    }
    if (contactChunks.length === chunks.length) {
      result.footContacts = concatBytes(contactChunks);
      result.footContactsShape = [1, writtenFrames, 4];
    }
    if (headingChunks.length === chunks.length) {
      result.globalRootHeading = concatFloat(headingChunks);
      result.globalRootHeadingShape = [1, writtenFrames, 2];
    }
    return result;
  }
};
var BrowserArdyRuntime = class _BrowserArdyRuntime {
  manifest;
  #tokenizer;
  #sessions;
  #disposed = false;
  constructor(manifest, tokenizer, sessions) {
    this.manifest = manifest;
    this.#tokenizer = tokenizer;
    this.#sessions = sessions;
  }
  static async create(assets, options = {}) {
    throwIfCancelled(options.signal);
    options.onProgress?.({
      stage: "loading-tokenizer",
      completed: 0,
      total: 1
    });
    const tokenizer = await LocalTokenizer.create(assets);
    throwIfCancelled(options.signal);
    options.onProgress?.({
      stage: "loading-tokenizer",
      completed: 1,
      total: 1
    });
    try {
      const sessions = await createRuntimeSessions(
        assets,
        (completed, total, message) => {
          throwIfCancelled(options.signal);
          options.onProgress?.({
            stage: "loading-sessions",
            completed,
            total,
            message
          });
        }
      );
      if (options.signal?.aborted) {
        await disposeRuntimeSessions(sessions);
        throw new RuntimeCancelledError("Model loading cancelled");
      }
      return new _BrowserArdyRuntime(assets.manifest, tokenizer, sessions);
    } catch (error) {
      await tokenizer.dispose();
      throw error;
    }
  }
  createGenerationSession(options) {
    if (this.#disposed) {
      throw new Error("Runtime has been disposed");
    }
    return new BrowserArdyGenerationSession(
      this.manifest,
      this.#tokenizer,
      this.#sessions,
      options
    );
  }
  async generate(options) {
    const frameCount = resolveFrameCount(this.manifest, options);
    const session = this.createGenerationSession({
      seed: options.seed,
      initialTranslation: options.initialTranslation,
      initialHeading: options.initialHeading
    });
    return session.generate({
      prompt: options.prompt,
      durationFrames: frameCount,
      cfgWeight: options.cfgWeight,
      historyFrames: options.historyFrames,
      signal: options.signal,
      onProgress: options.onProgress,
      onChunk: options.onChunk
    });
  }
  async dispose() {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    await Promise.all([
      this.#tokenizer.dispose(),
      disposeRuntimeSessions(this.#sessions)
    ]);
  }
};

// src/hash.ts
function exactBuffer(bytes) {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes.buffer;
  }
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
}
async function sha256Hex(bytes) {
  const subtle = globalThis.crypto?.subtle;
  if (subtle === void 0) {
    throw new Error("SHA-256 validation requires Web Crypto");
  }
  const digest = await subtle.digest("SHA-256", exactBuffer(bytes));
  return Array.from(
    new Uint8Array(digest),
    (value) => value.toString(16).padStart(2, "0")
  ).join("");
}

// src/resumable-transport.ts
var RESUMABLE_TRANSPORT_BLOCK_BYTES = 8 * 1024 * 1024;
var PARTIAL_MARKER_SCHEMA_VERSION = 2;
var PARTIAL_KIND_QUERY = "ardy-model-partial";
var PARTIAL_OFFSET_QUERY = "ardy-model-offset";
var PARTIAL_SHA256_QUERY = "ardy-model-sha256";
var PARTIAL_MARKER_KIND = "marker";
var PARTIAL_BLOCK_KIND = "block";
var MAX_MARKER_BYTES = 512 * 1024;
var SHA256_RE2 = /^[0-9a-f]{64}$/;
function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error ? signal.reason : new DOMException("Operation cancelled", "AbortError");
}
function canonicalTransportUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.hash !== "" || url.searchParams.has(PARTIAL_KIND_QUERY) || url.searchParams.has(PARTIAL_OFFSET_QUERY) || url.searchParams.has(PARTIAL_SHA256_QUERY)) {
    throw new TypeError(
      "Transport URL must be an HTTP(S) URL without credentials, fragment, or reserved partial-cache parameters"
    );
  }
  return url.href;
}
function partialMarkerUrl(transportUrl) {
  const url = new URL(transportUrl);
  url.searchParams.set(PARTIAL_KIND_QUERY, PARTIAL_MARKER_KIND);
  return url.href;
}
function partialBlockUrl(transportUrl, block) {
  const url = new URL(transportUrl);
  url.searchParams.set(PARTIAL_KIND_QUERY, PARTIAL_BLOCK_KIND);
  url.searchParams.set(PARTIAL_OFFSET_QUERY, String(block.offset));
  url.searchParams.set(PARTIAL_SHA256_QUERY, block.sha256);
  return url.href;
}
function isPartialEntryFor(candidateValue, transportUrl) {
  let candidate;
  try {
    candidate = new URL(candidateValue);
  } catch {
    return false;
  }
  const kind = candidate.searchParams.get(PARTIAL_KIND_QUERY);
  if (kind !== PARTIAL_MARKER_KIND && kind !== PARTIAL_BLOCK_KIND) {
    return false;
  }
  candidate.searchParams.delete(PARTIAL_KIND_QUERY);
  candidate.searchParams.delete(PARTIAL_OFFSET_QUERY);
  candidate.searchParams.delete(PARTIAL_SHA256_QUERY);
  return candidate.href === transportUrl;
}
function exactArrayBuffer(bytes) {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength && bytes.buffer instanceof ArrayBuffer) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
function cachedResponse(bytes, mediaType) {
  return new Response(exactArrayBuffer(bytes), {
    headers: {
      "content-length": String(bytes.byteLength),
      "content-type": mediaType
    }
  });
}
async function readBoundedResponse(response, maximumBytes, label) {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > maximumBytes)) {
    throw new Error(`${label} declares an invalid Content-Length`);
  }
  if (response.body === null) {
    throw new Error(`${label} has no response body`);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let completed = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      completed += result.value.byteLength;
      if (completed > maximumBytes) {
        throw new Error(`${label} exceeds ${maximumBytes} bytes`);
      }
      chunks.push(result.value);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {
    });
    throw error;
  }
  const output = new Uint8Array(completed);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}
async function readExactResponse(response, expectedBytes, label, signal) {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) !== expectedBytes)) {
    throw new Error(
      `${label} Content-Length does not match the expected ${expectedBytes} bytes`
    );
  }
  if (response.body === null) {
    if (expectedBytes === 0) return new Uint8Array();
    throw new Error(`${label} has no response body`);
  }
  const output = new Uint8Array(expectedBytes);
  const reader = response.body.getReader();
  let completed = 0;
  try {
    while (true) {
      throwIfAborted(signal);
      const result = await reader.read();
      throwIfAborted(signal);
      if (result.done) break;
      if (completed + result.value.byteLength > expectedBytes) {
        throw new Error(`${label} exceeds ${expectedBytes} bytes`);
      }
      output.set(result.value, completed);
      completed += result.value.byteLength;
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {
    });
    throw error;
  }
  if (completed !== expectedBytes) {
    throw new Error(
      `${label} size mismatch: expected ${expectedBytes}, got ${completed}`
    );
  }
  return output;
}
function finiteWholeNumber(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function validateMarker(value, transportUrl, description) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const candidate = value;
  if (candidate.schema_version !== PARTIAL_MARKER_SCHEMA_VERSION || candidate.transport_url !== transportUrl || candidate.transport_size_bytes !== description.transport.size_bytes || candidate.transport_sha256 !== description.transport.sha256 || candidate.block_size_bytes !== RESUMABLE_TRANSPORT_BLOCK_BYTES || typeof candidate.transport_sha256_verified !== "boolean" || !Array.isArray(candidate.blocks)) {
    return null;
  }
  const maximumBlocks = Math.ceil(
    description.transport.size_bytes / RESUMABLE_TRANSPORT_BLOCK_BYTES
  );
  if (candidate.blocks.length === 0 || candidate.blocks.length > maximumBlocks) {
    return null;
  }
  const blocks = [];
  let completed = 0;
  for (let index = 0; index < candidate.blocks.length; index += 1) {
    const rawBlock = candidate.blocks[index];
    if (typeof rawBlock !== "object" || rawBlock === null || Array.isArray(rawBlock)) {
      return null;
    }
    const block = rawBlock;
    const offset = finiteWholeNumber(block.offset);
    const sizeBytes = finiteWholeNumber(block.size_bytes);
    if (offset === null || sizeBytes === null || offset !== completed || sizeBytes <= 0 || sizeBytes > RESUMABLE_TRANSPORT_BLOCK_BYTES || typeof block.sha256 !== "string" || !SHA256_RE2.test(block.sha256) || completed + sizeBytes > description.transport.size_bytes || index < candidate.blocks.length - 1 && sizeBytes !== RESUMABLE_TRANSPORT_BLOCK_BYTES) {
      return null;
    }
    blocks.push({
      offset,
      size_bytes: sizeBytes,
      sha256: block.sha256
    });
    completed += sizeBytes;
  }
  if (candidate.transport_sha256_verified && completed !== description.transport.size_bytes) {
    return null;
  }
  return {
    schema_version: PARTIAL_MARKER_SCHEMA_VERSION,
    transport_url: transportUrl,
    transport_size_bytes: description.transport.size_bytes,
    transport_sha256: description.transport.sha256,
    block_size_bytes: RESUMABLE_TRANSPORT_BLOCK_BYTES,
    transport_sha256_verified: candidate.transport_sha256_verified,
    blocks
  };
}
async function readMarker(cache, transportUrl, description) {
  const response = await cache.match(partialMarkerUrl(transportUrl));
  if (response === void 0) return null;
  try {
    const bytes = await readBoundedResponse(
      response,
      MAX_MARKER_BYTES,
      "Partial transport marker"
    );
    const value = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    );
    return validateMarker(value, transportUrl, description);
  } catch {
    return null;
  }
}
async function writeMarker(cache, transportUrl, marker) {
  const bytes = new TextEncoder().encode(JSON.stringify(marker));
  if (bytes.byteLength > MAX_MARKER_BYTES) {
    throw new Error("Partial transport marker is too large");
  }
  await cache.put(
    partialMarkerUrl(transportUrl),
    cachedResponse(bytes, "application/json")
  );
}
async function referencedBlocksExist(cache, transportUrl, marker) {
  const responses = await Promise.all(
    marker.blocks.map(
      (block) => cache.match(partialBlockUrl(transportUrl, block))
    )
  );
  return responses.every((response, index) => {
    if (response === void 0) return false;
    const declaredLength = response.headers.get("content-length");
    return declaredLength !== null && /^\d+$/.test(declaredLength) && Number(declaredLength) === marker.blocks[index].size_bytes;
  });
}
async function removeOrphanBlocks(cache, transportUrl, marker) {
  const retained = /* @__PURE__ */ new Set([
    partialMarkerUrl(transportUrl),
    ...marker.blocks.map(
      (block) => partialBlockUrl(transportUrl, block)
    )
  ]);
  const deletions = [];
  for (const request of await cache.keys()) {
    if (isPartialEntryFor(request.url, transportUrl) && !retained.has(request.url)) {
      deletions.push(cache.delete(request));
    }
  }
  await Promise.all(deletions);
}
async function clearResumableTransport(cache, transportUrlValue) {
  const transportUrl = canonicalTransportUrl(transportUrlValue);
  const deletions = [];
  for (const request of await cache.keys()) {
    if (isPartialEntryFor(request.url, transportUrl)) {
      deletions.push(cache.delete(request));
    }
  }
  await Promise.all(deletions);
}
async function inspectResumableTransportCache(cache, transportUrlValue, description) {
  const transportUrl = canonicalTransportUrl(transportUrlValue);
  const marker = await readMarker(cache, transportUrl, description);
  if (marker === null || !await referencedBlocksExist(cache, transportUrl, marker)) {
    await clearResumableTransport(cache, transportUrl);
    return { sizeBytes: 0, complete: false };
  }
  await removeOrphanBlocks(cache, transportUrl, marker);
  const sizeBytes = markerCompleted(marker);
  return {
    sizeBytes,
    complete: marker.transport_sha256_verified && sizeBytes === description.transport.size_bytes
  };
}
async function restorePartialTransport(cache, transportUrl, description, output, signal) {
  const marker = await readMarker(cache, transportUrl, description);
  if (marker === null) {
    await clearResumableTransport(cache, transportUrl);
    return null;
  }
  try {
    let completed = 0;
    for (const block of marker.blocks) {
      throwIfAborted(signal);
      const response = await cache.match(
        partialBlockUrl(transportUrl, block)
      );
      if (response === void 0) {
        throw new Error("Partial transport block is missing");
      }
      const bytes = await readExactResponse(
        response,
        block.size_bytes,
        "Partial transport block",
        signal
      );
      if (await sha256Hex(bytes) !== block.sha256) {
        throw new Error("Partial transport block SHA-256 mismatch");
      }
      throwIfAborted(signal);
      output.set(bytes, block.offset);
      completed += bytes.byteLength;
    }
    await removeOrphanBlocks(cache, transportUrl, marker);
    return { marker, completed };
  } catch (error) {
    if (signal?.aborted) throw error;
    await clearResumableTransport(cache, transportUrl);
    return null;
  }
}
async function readCachedResumableTransport(options) {
  const transportUrl = canonicalTransportUrl(options.transportUrl);
  const expectedBytes = options.description.transport.size_bytes;
  const output = new Uint8Array(expectedBytes);
  const restored = await restorePartialTransport(
    options.cache,
    transportUrl,
    options.description,
    output,
    options.signal
  );
  if (restored?.completed !== expectedBytes) return null;
  if (!restored.marker.transport_sha256_verified) return null;
  try {
    await verifyTransport(
      output,
      options.description,
      options.label ?? `${transportUrl} gzip transport`
    );
    throwIfAborted(options.signal);
    return output;
  } catch (error) {
    if (options.signal?.aborted) throw error;
    await clearResumableTransport(options.cache, transportUrl);
    return null;
  }
}
function emptyMarker(transportUrl, description) {
  return {
    schema_version: PARTIAL_MARKER_SCHEMA_VERSION,
    transport_url: transportUrl,
    transport_size_bytes: description.transport.size_bytes,
    transport_sha256: description.transport.sha256,
    block_size_bytes: RESUMABLE_TRANSPORT_BLOCK_BYTES,
    transport_sha256_verified: false,
    blocks: []
  };
}
async function persistBlock(cache, transportUrl, marker, offset, bytes) {
  if (bytes.byteLength <= 0 || bytes.byteLength > RESUMABLE_TRANSPORT_BLOCK_BYTES) {
    throw new Error("Partial transport block has an invalid size");
  }
  const sha256 = await sha256Hex(bytes);
  const block = {
    offset,
    size_bytes: bytes.byteLength,
    sha256
  };
  const existingIndex = marker.blocks.findIndex(
    (candidate) => candidate.offset === offset
  );
  if (existingIndex !== -1 && existingIndex !== marker.blocks.length - 1) {
    throw new Error("Only the partial transport tail may be replaced");
  }
  const previous = existingIndex === -1 ? void 0 : marker.blocks[existingIndex];
  const blocks = existingIndex === -1 ? [...marker.blocks, block] : marker.blocks.map(
    (candidate, index) => index === existingIndex ? block : candidate
  );
  const nextMarker = {
    ...marker,
    transport_sha256_verified: false,
    blocks
  };
  const nextBlockUrl = partialBlockUrl(transportUrl, block);
  await cache.put(
    nextBlockUrl,
    cachedResponse(bytes, "application/octet-stream")
  );
  try {
    await writeMarker(cache, transportUrl, nextMarker);
  } catch (error) {
    await cache.delete(nextBlockUrl).catch(() => false);
    throw error;
  }
  if (previous !== void 0) {
    const previousUrl = partialBlockUrl(transportUrl, previous);
    if (previousUrl !== nextBlockUrl) {
      await cache.delete(previousUrl);
    }
  }
  return nextMarker;
}
function markerCompleted(marker) {
  return marker.blocks.reduce(
    (total, block) => total + block.size_bytes,
    0
  );
}
function currentBlockStart(marker) {
  const last = marker.blocks.at(-1);
  if (last !== void 0 && last.size_bytes < RESUMABLE_TRANSPORT_BLOCK_BYTES) {
    return last.offset;
  }
  return markerCompleted(marker);
}
async function readNetworkResponse(options) {
  const declaredLength = options.response.headers.get("content-length");
  if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) !== options.expectedBytes)) {
    throw new Error(
      `${options.label} Content-Length does not match the expected ${options.expectedBytes} bytes`
    );
  }
  if (options.response.body === null) {
    throw new Error(`${options.label} has no response body`);
  }
  const reader = options.response.body.getReader();
  let marker = options.marker;
  let completed = options.start;
  const end = options.start + options.expectedBytes;
  let blockStart = currentBlockStart(marker);
  let receivedNewBytes = false;
  const persistTail = async () => {
    if (!receivedNewBytes || completed <= blockStart) return;
    marker = await persistBlock(
      options.cache,
      options.transportUrl,
      marker,
      blockStart,
      options.output.slice(blockStart, completed)
    );
    blockStart = currentBlockStart(marker);
    receivedNewBytes = false;
  };
  try {
    while (true) {
      throwIfAborted(options.signal);
      const result = await reader.read();
      throwIfAborted(options.signal);
      if (result.done) break;
      if (completed + result.value.byteLength > end) {
        throw new Error(`${options.label} exceeds its declared size`);
      }
      options.output.set(result.value, completed);
      completed += result.value.byteLength;
      receivedNewBytes = true;
      while (blockStart + RESUMABLE_TRANSPORT_BLOCK_BYTES <= completed) {
        const blockEnd = blockStart + RESUMABLE_TRANSPORT_BLOCK_BYTES;
        marker = await persistBlock(
          options.cache,
          options.transportUrl,
          marker,
          blockStart,
          options.output.slice(blockStart, blockEnd)
        );
        blockStart = currentBlockStart(marker);
        receivedNewBytes = completed > markerCompleted(marker);
      }
      options.onProgress?.(completed);
      throwIfAborted(options.signal);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {
    });
    await persistTail();
    throw error;
  }
  if (completed !== end) {
    const error = new Error(
      `${options.label} size mismatch: expected ${options.expectedBytes}, got ${completed - options.start}`
    );
    await persistTail();
    throw error;
  }
  await persistTail();
  return marker;
}
function parseContentRange(response, expectedStart, expectedTotal) {
  const value = response.headers.get("content-range");
  if (value === null) return null;
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(value);
  if (match === null) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = Number(match[3]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || !Number.isSafeInteger(total) || start !== expectedStart || end !== expectedTotal - 1 || total !== expectedTotal || end < start) {
    return null;
  }
  const rangeBytes = end - start + 1;
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) !== rangeBytes)) {
    return null;
  }
  return rangeBytes;
}
async function discardResponse(response) {
  await response.body?.cancel().catch(() => {
  });
}
async function verifyTransport(bytes, description, label) {
  if (bytes.byteLength !== description.transport.size_bytes) {
    throw new Error(
      `Compressed size mismatch for ${label}: expected ${description.transport.size_bytes}, got ${bytes.byteLength}`
    );
  }
  const actual = await sha256Hex(bytes);
  if (actual !== description.transport.sha256) {
    throw new Error(
      `Compressed SHA-256 mismatch for ${label}: expected ${description.transport.sha256}, got ${actual}`
    );
  }
}
async function promoteTransport(cache, transportUrl, bytes) {
  if (bytes.byteLength > RESUMABLE_TRANSPORT_BLOCK_BYTES) return false;
  try {
    await cache.put(
      transportUrl,
      cachedResponse(bytes, "application/gzip")
    );
  } catch {
    return false;
  }
  await clearResumableTransport(cache, transportUrl);
  return true;
}
async function finalizeTransport(cache, transportUrl, marker, bytes) {
  if (await promoteTransport(cache, transportUrl, bytes)) return;
  await writeMarker(cache, transportUrl, {
    ...marker,
    transport_sha256_verified: true
  });
}
async function fetchCleanFullTransport(options, transportUrl, output, label) {
  throwIfAborted(options.signal);
  const response = await options.fetchRange(0, options.signal);
  throwIfAborted(options.signal);
  if (response.status !== 200) {
    throw new Error(
      `${label} clean download failed with HTTP ${response.status}`
    );
  }
  let marker = emptyMarker(transportUrl, options.description);
  marker = await readNetworkResponse({
    response,
    output,
    start: 0,
    expectedBytes: output.byteLength,
    cache: options.cache,
    transportUrl,
    marker,
    signal: options.signal,
    onProgress: options.onProgress,
    label
  });
  try {
    await verifyTransport(output, options.description, label);
  } catch (error) {
    await clearResumableTransport(options.cache, transportUrl);
    throw error;
  }
  throwIfAborted(options.signal);
  await finalizeTransport(
    options.cache,
    transportUrl,
    marker,
    output
  );
  throwIfAborted(options.signal);
  return output;
}
async function loadResumableTransport(options) {
  const transportUrl = canonicalTransportUrl(options.transportUrl);
  const expectedBytes = options.description.transport.size_bytes;
  const label = options.label ?? `${transportUrl} gzip transport`;
  if (!Number.isSafeInteger(expectedBytes) || expectedBytes <= 0) {
    throw new RangeError(`${label} declares an invalid byte length`);
  }
  throwIfAborted(options.signal);
  let reportedBytes = 0;
  const reportProgress = (completed2) => {
    const bounded = Math.max(0, Math.min(expectedBytes, completed2));
    if (bounded <= reportedBytes) return;
    reportedBytes = bounded;
    options.onProgress?.(bounded);
  };
  const reportStreamingProgress = (completed2) => {
    reportProgress(Math.min(completed2, expectedBytes - 1));
  };
  const operationOptions = {
    ...options,
    onProgress: reportStreamingProgress
  };
  const cleanFullTransport = async () => {
    const bytes = await fetchCleanFullTransport(
      operationOptions,
      transportUrl,
      new Uint8Array(expectedBytes),
      label
    );
    reportProgress(expectedBytes);
    return bytes;
  };
  const output = new Uint8Array(expectedBytes);
  const restored = await restorePartialTransport(
    options.cache,
    transportUrl,
    options.description,
    output,
    options.signal
  );
  let marker = restored?.marker ?? emptyMarker(transportUrl, options.description);
  let completed = restored?.completed ?? 0;
  if (completed > 0) reportStreamingProgress(completed);
  throwIfAborted(options.signal);
  if (completed === expectedBytes) {
    try {
      await verifyTransport(output, options.description, label);
    } catch {
      await clearResumableTransport(options.cache, transportUrl);
      return cleanFullTransport();
    }
    throwIfAborted(options.signal);
    await finalizeTransport(
      options.cache,
      transportUrl,
      marker,
      output
    );
    throwIfAborted(options.signal);
    reportProgress(expectedBytes);
    return output;
  }
  const response = await options.fetchRange(completed, options.signal);
  throwIfAborted(options.signal);
  let joinedPartial = completed > 0;
  if (completed > 0 && response.status === 200) {
    await clearResumableTransport(options.cache, transportUrl);
    marker = emptyMarker(transportUrl, options.description);
    completed = 0;
    joinedPartial = false;
  } else if (completed > 0 && response.status === 206) {
    const rangeBytes = parseContentRange(
      response,
      completed,
      expectedBytes
    );
    if (rangeBytes === null) {
      await discardResponse(response);
      await clearResumableTransport(options.cache, transportUrl);
      return cleanFullTransport();
    }
  } else if (completed > 0) {
    await discardResponse(response);
    await clearResumableTransport(options.cache, transportUrl);
    return cleanFullTransport();
  } else if (response.status !== 200) {
    throw new Error(`${label} download failed with HTTP ${response.status}`);
  }
  const responseBytes2 = response.status === 206 ? expectedBytes - completed : expectedBytes;
  marker = await readNetworkResponse({
    response,
    output,
    start: completed,
    expectedBytes: responseBytes2,
    cache: options.cache,
    transportUrl,
    marker,
    signal: options.signal,
    onProgress: reportStreamingProgress,
    label
  });
  try {
    await verifyTransport(output, options.description, label);
  } catch (error) {
    await clearResumableTransport(options.cache, transportUrl);
    if (joinedPartial) {
      return cleanFullTransport();
    }
    throw error;
  }
  throwIfAborted(options.signal);
  await finalizeTransport(
    options.cache,
    transportUrl,
    marker,
    output
  );
  throwIfAborted(options.signal);
  reportProgress(expectedBytes);
  return output;
}

// src/model-assets.ts
var MODEL_CACHE_PREFIX = "ardy-mini-model-files-v1-";
var MODEL_CACHE_MARKER_QUERY = "ardy-model-cache-complete";
var MODEL_CACHE_MARKER_VERSION = 1;
var MAX_MANIFEST_BYTES = 16 * 1024 * 1024;
var MAX_CACHE_MARKER_BYTES = 64 * 1024;
var MAX_MODEL_BYTES = 8 * 1024 * 1024 * 1024;
var MAX_MODEL_FILES = 1e4;
var SHA256_RE3 = /^[0-9a-f]{64}$/;
function throwIfAborted2(signal) {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new DOMException("Operation cancelled", "AbortError");
  }
}
function locationHref() {
  return typeof globalThis.location === "undefined" ? void 0 : globalThis.location.href;
}
function normalizeModelBaseUrl(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError("Model base URL must be a non-empty string");
  }
  let url;
  try {
    url = new URL(value, locationHref());
  } catch (error) {
    throw new TypeError("Model base URL must be a valid HTTP(S) URL", {
      cause: error
    });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") {
    throw new TypeError(
      "Model base URL must be an HTTP(S) URL without credentials, query, or fragment"
    );
  }
  if (!url.pathname.endsWith("/")) {
    url.pathname += "/";
  }
  return url.href;
}
function manifestUrl(baseUrl) {
  return new URL(MODEL_MANIFEST_FILE, baseUrl).href;
}
function cacheMarkerUrl(baseUrl) {
  const url = new URL(MODEL_MANIFEST_FILE, baseUrl);
  url.searchParams.set(MODEL_CACHE_MARKER_QUERY, "1");
  return url.href;
}
function cacheStorage() {
  return typeof globalThis.caches === "undefined" ? null : globalThis.caches;
}
function exactArrayBuffer2(bytes) {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength && bytes.buffer instanceof ArrayBuffer) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
function finiteSafeTotal(values, label) {
  let total = 0;
  for (const value of values) {
    total += value;
    if (!Number.isSafeInteger(total) || total > MAX_MODEL_BYTES) {
      throw new RangeError(`${label} exceeds ${MAX_MODEL_BYTES} bytes`);
    }
  }
  return total;
}
function modelTransportSize(manifest) {
  return finiteSafeTotal(
    Object.values(manifest.files).map(
      (description) => description.transport.size_bytes
    ),
    "Compressed model"
  );
}
function modelRawSize(manifest) {
  return finiteSafeTotal(
    Object.values(manifest.files).map(
      (description) => description.size_bytes
    ),
    "Decompressed model"
  );
}
function decodeJson(bytes, path) {
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    );
  } catch (error) {
    throw new Error(
      `Could not parse ${path}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}
async function readKnownLength(stream, expectedBytes, label, options = {}) {
  if (!Number.isSafeInteger(expectedBytes) || expectedBytes < 0 || expectedBytes > MAX_MODEL_BYTES) {
    throw new RangeError(`${label} declares an invalid byte length`);
  }
  const output = new Uint8Array(expectedBytes);
  const reader = stream.getReader();
  let completed = 0;
  try {
    while (true) {
      throwIfAborted2(options.signal);
      const result = await reader.read();
      throwIfAborted2(options.signal);
      if (result.done) break;
      if (completed + result.value.byteLength > expectedBytes) {
        throw new Error(
          `${label} exceeds its declared size of ${expectedBytes} bytes`
        );
      }
      output.set(result.value, completed);
      completed += result.value.byteLength;
      options.onChunk?.(completed);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {
    });
    throw error;
  }
  if (completed !== expectedBytes) {
    throw new Error(
      `${label} size mismatch: expected ${expectedBytes}, got ${completed}`
    );
  }
  return output;
}
async function responseBytes(response, expectedBytes, label, options = {}) {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) !== expectedBytes)) {
    throw new Error(
      `${label} Content-Length does not match the expected ${expectedBytes} bytes`
    );
  }
  if (response.body === null) {
    if (expectedBytes !== 0) {
      throw new Error(`${label} has no response body`);
    }
    return new Uint8Array();
  }
  return readKnownLength(response.body, expectedBytes, label, options);
}
async function readBounded(stream, maximumBytes, label, signal) {
  const reader = stream.getReader();
  const chunks = [];
  let byteLength = 0;
  try {
    while (true) {
      throwIfAborted2(signal);
      const result = await reader.read();
      throwIfAborted2(signal);
      if (result.done) break;
      byteLength += result.value.byteLength;
      if (byteLength > maximumBytes) {
        throw new RangeError(`${label} exceeds ${maximumBytes} bytes`);
      }
      chunks.push(result.value);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {
    });
    throw error;
  }
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
function gzipDecompressionStream(bytes, label) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("This browser does not support gzip decompression");
  }
  try {
    const decompressor = new DecompressionStream("gzip");
    const input = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      }
    });
    return input.pipeThrough(
      decompressor
    );
  } catch (error) {
    throw new Error(`Could not initialize gzip decompression for ${label}`, {
      cause: error
    });
  }
}
async function decompressManifest(transport, signal) {
  try {
    return await readBounded(
      gzipDecompressionStream(transport, MODEL_MANIFEST_FILE),
      MAX_MANIFEST_BYTES,
      `Decompressed ${MODEL_MANIFEST_FILE}`,
      signal
    );
  } catch (error) {
    throw new Error(
      `Could not decompress ${MODEL_MANIFEST_FILE}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
}
async function fetchResponse(url, signal) {
  throwIfAborted2(signal);
  const response = await fetch(url, {
    cache: "no-cache",
    credentials: "omit",
    mode: "cors",
    redirect: "follow",
    signal
  });
  throwIfAborted2(signal);
  if (!response.ok) {
    throw new Error(
      `Could not download ${url}: HTTP ${response.status} ${response.statusText}`.trim()
    );
  }
  return response;
}
async function fetchTransportRangeResponse(url, offset, signal) {
  throwIfAborted2(signal);
  const response = await fetch(url, {
    cache: "no-cache",
    credentials: "omit",
    headers: offset > 0 ? {
      Range: `bytes=${offset}-`
    } : void 0,
    mode: "cors",
    redirect: "follow",
    signal
  });
  throwIfAborted2(signal);
  return response;
}
function markerFor(source) {
  return {
    schema_version: MODEL_CACHE_MARKER_VERSION,
    base_url: source.baseUrl,
    manifest_sha256: source.manifestSha256,
    manifest_transport_sha256: source.manifestTransportSha256,
    manifest_transport_size_bytes: source.manifestTransportBytes.byteLength,
    model_id: source.manifest.model.id,
    revision: source.manifest.model.revision,
    file_count: Object.keys(source.manifest.files).length,
    transport_size_bytes: modelTransportSize(source.manifest),
    raw_size_bytes: modelRawSize(source.manifest),
    completed_at: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function validateMarker2(value, source) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const marker = value;
  return marker.schema_version === MODEL_CACHE_MARKER_VERSION && marker.base_url === source.baseUrl && marker.manifest_sha256 === source.manifestSha256 && marker.manifest_transport_sha256 === source.manifestTransportSha256 && marker.manifest_transport_size_bytes === source.manifestTransportBytes.byteLength && marker.model_id === source.manifest.model.id && marker.revision === source.manifest.model.revision && marker.file_count === Object.keys(source.manifest.files).length && marker.transport_size_bytes === modelTransportSize(source.manifest) && marker.raw_size_bytes === modelRawSize(source.manifest) && typeof marker.completed_at === "string" && marker.completed_at.length > 0;
}
function markerManifestTransport(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const marker = value;
  if (marker.schema_version !== MODEL_CACHE_MARKER_VERSION || typeof marker.manifest_transport_sha256 !== "string" || !SHA256_RE3.test(marker.manifest_transport_sha256) || typeof marker.manifest_transport_size_bytes !== "number" || !Number.isSafeInteger(marker.manifest_transport_size_bytes) || marker.manifest_transport_size_bytes <= 0 || marker.manifest_transport_size_bytes > MAX_MANIFEST_BYTES) {
    return null;
  }
  return {
    sha256: marker.manifest_transport_sha256,
    sizeBytes: marker.manifest_transport_size_bytes
  };
}
async function cacheNameFor(baseUrl, manifest, manifestSha256) {
  const identity = new TextEncoder().encode(
    `${baseUrl}\0${manifest.model.id}\0${manifest.model.revision}`
  );
  const identityHash = await sha256Hex(identity);
  return `${MODEL_CACHE_PREFIX}${identityHash.slice(0, 20)}-` + manifestSha256;
}
async function sourceFromBytes(baseUrl, rawBytes, transportBytes) {
  const manifest = validateModelManifest(
    decodeJson(rawBytes, MODEL_MANIFEST_FILE)
  );
  const fileCount = Object.keys(manifest.files).length;
  if (fileCount === 0 || fileCount > MAX_MODEL_FILES) {
    throw new RangeError(
      `${MODEL_MANIFEST_FILE} must declare 1\u2013${MAX_MODEL_FILES} files`
    );
  }
  modelTransportSize(manifest);
  modelRawSize(manifest);
  const manifestSha256 = await sha256Hex(rawBytes);
  return {
    baseUrl,
    manifestUrl: manifestUrl(baseUrl),
    manifest,
    manifestSha256,
    cacheName: await cacheNameFor(baseUrl, manifest, manifestSha256),
    manifestBytes: rawBytes,
    manifestTransportBytes: transportBytes,
    manifestTransportSha256: await sha256Hex(transportBytes)
  };
}
async function cachedSourceForBaseUrl(baseUrl) {
  const storage = cacheStorage();
  if (storage === null) return null;
  const names = (await storage.keys()).filter((name) => name.startsWith(MODEL_CACHE_PREFIX)).sort().reverse();
  for (const name of names) {
    const cache = await storage.open(name);
    const markerResponse = await cache.match(cacheMarkerUrl(baseUrl));
    const manifestResponse = await cache.match(manifestUrl(baseUrl));
    if (markerResponse === void 0 || manifestResponse === void 0) {
      continue;
    }
    try {
      if (markerResponse.body === null) continue;
      const markerBytes = await readBounded(
        markerResponse.body,
        MAX_CACHE_MARKER_BYTES,
        "model cache completion marker"
      );
      const marker = decodeJson(
        markerBytes,
        "model cache completion marker"
      );
      const transportIdentity = markerManifestTransport(marker);
      if (transportIdentity === null) continue;
      const transportBytes = await responseBytes(
        manifestResponse,
        transportIdentity.sizeBytes,
        MODEL_MANIFEST_FILE
      );
      if (await sha256Hex(transportBytes) !== transportIdentity.sha256) {
        continue;
      }
      const rawBytes = await decompressManifest(transportBytes);
      const source = await sourceFromBytes(
        baseUrl,
        rawBytes,
        transportBytes
      );
      if (source.cacheName !== name || !validateMarker2(marker, source)) {
        continue;
      }
      return source;
    } catch {
    }
  }
  return null;
}
async function fetchModelManifest(value, options = {}) {
  const baseUrl = normalizeModelBaseUrl(value);
  const url = manifestUrl(baseUrl);
  try {
    const response = await fetchResponse(url, options.signal);
    const declaredLength = response.headers.get("content-length");
    const size = declaredLength === null ? -1 : Number.parseInt(declaredLength, 10);
    let transportBytes;
    if (declaredLength === null) {
      if (response.body === null) {
        throw new Error(`${MODEL_MANIFEST_FILE} has no response body`);
      }
      transportBytes = await readBounded(
        response.body,
        MAX_MANIFEST_BYTES,
        MODEL_MANIFEST_FILE,
        options.signal
      );
    } else {
      if (size <= 0 || !Number.isSafeInteger(size) || size > MAX_MANIFEST_BYTES) {
        throw new RangeError(
          `${MODEL_MANIFEST_FILE} exceeds ${MAX_MANIFEST_BYTES} bytes`
        );
      }
      transportBytes = await responseBytes(
        response,
        size,
        MODEL_MANIFEST_FILE,
        { signal: options.signal }
      );
    }
    const rawBytes = await decompressManifest(
      transportBytes,
      options.signal
    );
    return sourceFromBytes(baseUrl, rawBytes, transportBytes);
  } catch (networkError) {
    throwIfAborted2(options.signal);
    const cached = await cachedSourceForBaseUrl(baseUrl);
    if (cached !== null) return cached;
    throw networkError;
  }
}
function emptyCacheStatus(source, supported) {
  return {
    supported,
    cached: false,
    complete: false,
    cacheName: source.cacheName,
    modelId: source.manifest.model.id,
    revision: source.manifest.model.revision,
    manifestSha256: source.manifestSha256,
    fileCount: Object.keys(source.manifest.files).length,
    cachedFileCount: 0,
    transportSizeBytes: modelTransportSize(source.manifest),
    cachedTransportSizeBytes: 0,
    rawSizeBytes: modelRawSize(source.manifest)
  };
}
async function cachedInventory(cache, source) {
  let cachedFileCount = 0;
  let cachedTransportSizeBytes = 0;
  const descriptions = Object.values(source.manifest.files);
  const inventory = await Promise.all(
    descriptions.map(async (description) => {
      const transportUrl = new URL(
        description.transport.path,
        source.baseUrl
      ).href;
      const response = await cache.match(transportUrl);
      if (response !== void 0) {
        return {
          complete: true,
          sizeBytes: description.transport.size_bytes
        };
      }
      const resumable = await inspectResumableTransportCache(
        cache,
        transportUrl,
        description
      );
      return {
        complete: resumable.complete,
        sizeBytes: resumable.sizeBytes
      };
    })
  );
  for (const entry of inventory) {
    if (entry.complete) cachedFileCount += 1;
    cachedTransportSizeBytes += entry.sizeBytes;
  }
  return { cachedFileCount, cachedTransportSizeBytes };
}
async function inspectModelCache(source) {
  const storage = cacheStorage();
  if (storage === null) return emptyCacheStatus(source, false);
  if (!await storage.has(source.cacheName)) {
    return emptyCacheStatus(source, true);
  }
  const cache = await storage.open(source.cacheName);
  const [inventory, markerResponse, manifestResponse] = await Promise.all([
    cachedInventory(cache, source),
    cache.match(cacheMarkerUrl(source.baseUrl)),
    cache.match(source.manifestUrl)
  ]);
  if (markerResponse === void 0 || manifestResponse === void 0) {
    return {
      ...emptyCacheStatus(source, true),
      cached: true,
      ...inventory
    };
  }
  try {
    if (markerResponse.body === null) {
      throw new Error("Model cache completion marker has no body");
    }
    const marker = decodeJson(
      await readBounded(
        markerResponse.body,
        MAX_CACHE_MARKER_BYTES,
        "model cache completion marker"
      ),
      "model cache completion marker"
    );
    if (!validateMarker2(marker, source)) {
      return {
        ...emptyCacheStatus(source, true),
        cached: true,
        ...inventory
      };
    }
    const cachedManifestTransport = await responseBytes(
      manifestResponse,
      source.manifestTransportBytes.byteLength,
      MODEL_MANIFEST_FILE
    );
    if (await sha256Hex(cachedManifestTransport) !== source.manifestTransportSha256) {
      return {
        ...emptyCacheStatus(source, true),
        cached: true,
        ...inventory
      };
    }
    const cachedManifest = await decompressManifest(
      cachedManifestTransport
    );
    if (cachedManifest.byteLength !== source.manifestBytes.byteLength || await sha256Hex(cachedManifest) !== source.manifestSha256) {
      return {
        ...emptyCacheStatus(source, true),
        cached: true,
        ...inventory
      };
    }
    if (inventory.cachedFileCount !== Object.keys(source.manifest.files).length) {
      return {
        ...emptyCacheStatus(source, true),
        cached: true,
        ...inventory
      };
    }
    return {
      ...emptyCacheStatus(source, true),
      cached: true,
      complete: true,
      ...inventory
    };
  } catch {
    return {
      ...emptyCacheStatus(source, true),
      cached: true,
      ...inventory
    };
  }
}
async function clearModelCache(source) {
  const storage = cacheStorage();
  if (storage === null) return;
  if (source !== void 0) {
    await storage.delete(source.cacheName);
    return;
  }
  const deletions = [];
  for (const name of await storage.keys()) {
    if (name.startsWith(MODEL_CACHE_PREFIX)) {
      deletions.push(storage.delete(name));
    }
  }
  await Promise.all(deletions);
}
function cachedResponse2(bytes, mediaType) {
  return new Response(exactArrayBuffer2(bytes), {
    headers: {
      "content-length": String(bytes.byteLength),
      "content-type": mediaType
    }
  });
}
async function verifyTransport2(bytes, description, path) {
  if (bytes.byteLength !== description.transport.size_bytes) {
    throw new Error(
      `Compressed size mismatch for ${path}: expected ${description.transport.size_bytes}, got ${bytes.byteLength}`
    );
  }
  const actualHash = await sha256Hex(bytes);
  if (actualHash !== description.transport.sha256) {
    throw new Error(
      `Compressed SHA-256 mismatch for ${path}: expected ${description.transport.sha256}, got ${actualHash}`
    );
  }
}
async function decompressAndVerify(bytes, description, path, signal) {
  throwIfAborted2(signal);
  let raw;
  try {
    raw = await readKnownLength(
      gzipDecompressionStream(bytes, path),
      description.size_bytes,
      path,
      { signal }
    );
  } catch (error) {
    throw new Error(
      `Could not decompress ${path}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
  const actualHash = await sha256Hex(raw);
  throwIfAborted2(signal);
  if (actualHash !== description.sha256) {
    throw new Error(
      `SHA-256 mismatch for ${path}: expected ${description.sha256}, got ${actualHash}`
    );
  }
  return raw;
}
async function readTransportResponse(response, description, path, signal, onChunk) {
  const bytes = await responseBytes(
    response,
    description.transport.size_bytes,
    `${path} gzip transport`,
    { signal, onChunk }
  );
  await verifyTransport2(bytes, description, path);
  throwIfAborted2(signal);
  return bytes;
}
async function removeOlderSourceCaches(source) {
  const storage = cacheStorage();
  if (storage === null) return;
  const sourceRevisionPrefix = source.cacheName.slice(
    0,
    source.cacheName.length - source.manifestSha256.length
  );
  const removals = [];
  for (const name of await storage.keys()) {
    if (name === source.cacheName || !name.startsWith(sourceRevisionPrefix)) {
      continue;
    }
    removals.push(storage.delete(name));
  }
  await Promise.all(removals);
}
var ModelAssets = class {
  manifest;
  source;
  #cache;
  #memoryTransports;
  #loaded = /* @__PURE__ */ new Map();
  #inFlight = /* @__PURE__ */ new Map();
  #verifiedTransports;
  #signal;
  #onProgress;
  #verifiedRawFiles = /* @__PURE__ */ new Set();
  constructor(source, options = {}) {
    this.source = source;
    this.manifest = source.manifest;
    this.#cache = options.cache ?? null;
    this.#memoryTransports = new Map(options.memoryTransports);
    this.#verifiedTransports = new Set(options.verifiedTransports);
    this.#signal = options.signal;
    this.#onProgress = options.onProgress;
  }
  has(path) {
    return Object.hasOwn(this.manifest.files, normalizeModelPath(path));
  }
  async #load(path) {
    throwIfAborted2(this.#signal);
    const description = this.manifest.files[path];
    if (description === void 0) {
      throw new Error(`Model does not contain ${JSON.stringify(path)}`);
    }
    const transportUrl = new URL(
      description.transport.path,
      this.source.baseUrl
    ).href;
    let transport = this.#memoryTransports.get(path);
    let transportVerified = transport !== void 0 && this.#verifiedTransports.has(path);
    if (transport === void 0 && this.#cache !== null) {
      const response = await this.#cache.match(transportUrl);
      if (response === void 0) {
        transport = await readCachedResumableTransport({
          cache: this.#cache,
          transportUrl,
          description,
          signal: this.#signal,
          label: path
        }) ?? void 0;
        transportVerified = transport !== void 0;
      } else {
        if (this.#verifiedTransports.has(path)) {
          transport = await responseBytes(
            response,
            description.transport.size_bytes,
            `${path} gzip transport`,
            { signal: this.#signal }
          );
          transportVerified = true;
        } else {
          transport = await readTransportResponse(
            response,
            description,
            path,
            this.#signal
          );
          transportVerified = true;
        }
      }
    }
    if (transport === void 0) {
      throw new Error(`Model file is unavailable ${JSON.stringify(path)}`);
    }
    if (!transportVerified) {
      await verifyTransport2(transport, description, path);
    }
    const raw = await decompressAndVerify(
      transport,
      description,
      path,
      this.#signal
    );
    this.#verifiedRawFiles.add(path);
    this.#onProgress?.({
      stage: "verifying-model",
      completed: this.#verifiedRawFiles.size,
      total: Object.keys(this.manifest.files).length,
      message: path
    });
    this.#loaded.set(path, raw);
    return raw;
  }
  async read(path) {
    const canonicalPath = normalizeModelPath(path);
    const loaded = this.#loaded.get(canonicalPath);
    if (loaded !== void 0) return loaded;
    const inFlight = this.#inFlight.get(canonicalPath);
    if (inFlight !== void 0) return inFlight;
    const promise = this.#load(canonicalPath).finally(() => {
      this.#inFlight.delete(canonicalPath);
    });
    this.#inFlight.set(canonicalPath, promise);
    return promise;
  }
  /**
   * Drop decompressed and memory-only transport bytes once their consumer has
   * initialized. Persistent Cache Storage data remains available for reloads.
   */
  release(path) {
    const canonicalPath = normalizeModelPath(path);
    this.#loaded.delete(canonicalPath);
    this.#memoryTransports.delete(canonicalPath);
  }
  hasVerifiedAllFiles() {
    return this.#verifiedRawFiles.size === Object.keys(this.manifest.files).length;
  }
};
async function loadModelAssets(baseUrl, onProgress, signal) {
  const source = await fetchModelManifest(baseUrl, { signal });
  throwIfAborted2(signal);
  const status = await inspectModelCache(source);
  const storage = cacheStorage();
  if (status.complete && storage !== null) {
    onProgress?.({
      stage: "downloading-model",
      completed: status.transportSizeBytes,
      total: status.transportSizeBytes,
      message: "Cached model"
    });
    return new ModelAssets(source, {
      cache: await storage.open(source.cacheName),
      signal,
      onProgress
    });
  }
  const entries = Object.entries(source.manifest.files);
  const totalBytes = modelTransportSize(source.manifest);
  const memoryTransports = /* @__PURE__ */ new Map();
  let cache = null;
  let completedBytes = 0;
  const verifiedTransports = /* @__PURE__ */ new Set();
  if (storage !== null) {
    cache = await storage.open(source.cacheName);
    await cache.put(
      source.manifestUrl,
      cachedResponse2(
        source.manifestTransportBytes,
        "application/gzip"
      )
    );
  }
  for (const [path, description] of entries) {
    throwIfAborted2(signal);
    const transportUrl = new URL(
      description.transport.path,
      source.baseUrl
    ).href;
    let transport;
    if (cache !== null) {
      const cached = await cache.match(transportUrl);
      if (cached !== void 0) {
        try {
          transport = await readTransportResponse(
            cached,
            description,
            path,
            signal
          );
        } catch (error) {
          if (signal?.aborted) throw error;
          await cache.delete(transportUrl);
        }
      }
    }
    if (transport === void 0) {
      const fileStart = completedBytes;
      const reportFileProgress = (fileBytes) => onProgress?.({
        stage: "downloading-model",
        completed: fileStart + fileBytes,
        total: totalBytes,
        message: path
      });
      if (cache === null) {
        const response = await fetchResponse(transportUrl, signal);
        transport = await readTransportResponse(
          response,
          description,
          path,
          signal,
          reportFileProgress
        );
      } else {
        transport = await loadResumableTransport({
          cache,
          transportUrl,
          description,
          fetchRange: (offset, rangeSignal) => fetchTransportRangeResponse(
            transportUrl,
            offset,
            rangeSignal ?? signal
          ),
          signal,
          onProgress: reportFileProgress,
          label: path
        });
      }
    } else {
      onProgress?.({
        stage: "downloading-model",
        completed: completedBytes + transport.byteLength,
        total: totalBytes,
        message: path
      });
    }
    completedBytes += transport.byteLength;
    verifiedTransports.add(path);
    if (cache === null) {
      memoryTransports.set(path, transport);
    }
  }
  return new ModelAssets(source, {
    cache,
    memoryTransports,
    verifiedTransports,
    signal,
    onProgress
  });
}
async function markModelCacheComplete(assets) {
  const source = assets.source;
  const storage = cacheStorage();
  if (storage === null) return;
  if (!assets.hasVerifiedAllFiles()) {
    throw new Error(
      "Cannot complete model cache before every model file is verified"
    );
  }
  const status = await inspectModelCache(source);
  if (status.complete) return;
  const cache = await storage.open(source.cacheName);
  if (status.cachedFileCount !== Object.keys(source.manifest.files).length) {
    throw new Error(
      "Cannot complete model cache with missing model transports"
    );
  }
  const marker = new TextEncoder().encode(
    JSON.stringify(markerFor(source))
  );
  await cache.put(
    cacheMarkerUrl(source.baseUrl),
    cachedResponse2(marker, "application/json")
  );
  await removeOlderSourceCaches(source);
}

// src/model-variant.ts
function preferredModelVariant(shaderF16) {
  return shaderF16 ? "fp16" : "fp32";
}

// src/postprocess.ts
var DEFAULT_CONTACT_THRESHOLD = 0.5;
var DEFAULT_ROOT_MARGIN = 0.04;
var DEFAULT_CONSTRAINT_BLEND_FRAMES = 8;
var DEFAULT_FOOT_LOCK_STRENGTH = 0.8;
var DEFAULT_FOOT_LOCK_RAMP_FRAMES = 2;
var DEFAULT_MAX_FOOT_CORRECTION = 0.25;
var DEFAULT_MAX_ROOT_CORRECTION = 1e3;
var DEFAULT_MAX_POSITION_MAGNITUDE = 1e6;
var MAX_FINITE_FLOAT32_MAGNITUDE = 3e38;
var MAX_FRAMES = 1e6;
var MAX_JOINTS = 1024;
var MAX_ROOT_COMPONENTS = 256;
function finiteNumber(value, fallback, label, min2, max) {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved) || resolved < min2 || resolved > max) {
    throw new RangeError(`${label} must be a finite number in [${min2}, ${max}]`);
  }
  return resolved;
}
function safeInteger(value, fallback, label, min2, max) {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved < min2 || resolved > max) {
    throw new RangeError(`${label} must be an integer in [${min2}, ${max}]`);
  }
  return resolved;
}
function resolveOptions(options) {
  return {
    contactThreshold: finiteNumber(
      options.contactThreshold,
      DEFAULT_CONTACT_THRESHOLD,
      "Contact threshold",
      0,
      1
    ),
    rootMargin: finiteNumber(
      options.rootMargin,
      DEFAULT_ROOT_MARGIN,
      "Root margin",
      0,
      DEFAULT_MAX_POSITION_MAGNITUDE
    ),
    constraintBlendFrames: safeInteger(
      options.constraintBlendFrames,
      DEFAULT_CONSTRAINT_BLEND_FRAMES,
      "Constraint blend frames",
      0,
      MAX_FRAMES
    ),
    footLockStrength: finiteNumber(
      options.footLockStrength,
      DEFAULT_FOOT_LOCK_STRENGTH,
      "Foot-lock strength",
      0,
      1
    ),
    footLockRampFrames: safeInteger(
      options.footLockRampFrames,
      DEFAULT_FOOT_LOCK_RAMP_FRAMES,
      "Foot-lock ramp frames",
      1,
      MAX_FRAMES
    ),
    maxFootCorrectionPerFrame: finiteNumber(
      options.maxFootCorrectionPerFrame,
      DEFAULT_MAX_FOOT_CORRECTION,
      "Maximum foot correction",
      0,
      DEFAULT_MAX_POSITION_MAGNITUDE
    ),
    maxRootCorrection: finiteNumber(
      options.maxRootCorrection,
      DEFAULT_MAX_ROOT_CORRECTION,
      "Maximum root correction",
      0,
      DEFAULT_MAX_POSITION_MAGNITUDE
    ),
    maxPositionMagnitude: finiteNumber(
      options.maxPositionMagnitude,
      DEFAULT_MAX_POSITION_MAGNITUDE,
      "Maximum position magnitude",
      1,
      MAX_FINITE_FLOAT32_MAGNITUDE
    )
  };
}
function validateFiniteTrack(values, expectedLength, label, maximumMagnitude) {
  if (values.length !== expectedLength) {
    throw new RangeError(
      `${label} must contain ${expectedLength} values; received ${values.length}`
    );
  }
  for (let index = 0; index < values.length; index += 1) {
    const value = Number(values[index]);
    if (!Number.isFinite(value)) {
      throw new RangeError(`${label} contains a non-finite value at index ${index}`);
    }
    if (Math.abs(value) > maximumMagnitude) {
      throw new RangeError(
        `${label} exceeds the configured coordinate bound at index ${index}`
      );
    }
  }
}
function resolveRootAccess(input, maximumMagnitude) {
  const rootJointIndex = safeInteger(
    input.rootJointIndex,
    0,
    "Root joint index",
    0,
    input.jointCount - 1
  );
  if (input.roots === void 0) {
    return {
      values: void 0,
      components: 3,
      indices: [0, 1, 2],
      rootJointIndex
    };
  }
  const components = safeInteger(
    input.roots.components,
    3,
    "Root-track component count",
    3,
    MAX_ROOT_COMPONENTS
  );
  const indices = input.roots.positionIndices ?? [0, 1, 2];
  const seen = /* @__PURE__ */ new Set();
  for (const [axis, index] of ["x", "y", "z"].map(
    (axis2, index2) => [axis2, indices[index2]]
  )) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= components || seen.has(index)) {
      throw new RangeError(`Root ${axis} index is invalid for ${components} components`);
    }
    seen.add(index);
  }
  validateFiniteTrack(
    input.roots.values,
    input.frameCount * components,
    "Root track",
    maximumMagnitude
  );
  return {
    values: input.roots.values.slice(),
    components,
    indices,
    rootJointIndex
  };
}
function positionOffset(frame, joint, jointCount) {
  return (frame * jointCount + joint) * 3;
}
function rootValue(positions, access, frame, axis, jointCount) {
  if (access.values !== void 0) {
    return access.values[frame * access.components + access.indices[axis]];
  }
  return positions[positionOffset(frame, access.rootJointIndex, jointCount) + axis];
}
function clampMagnitude(x, z, maximum) {
  const magnitude = Math.hypot(x, z);
  if (magnitude === 0 || magnitude <= maximum) return [x, z];
  const scale = maximum / magnitude;
  return [x * scale, z * scale];
}
function boundedFloat32(value, maximumMagnitude) {
  if (!Number.isFinite(value)) {
    throw new RangeError("Motion correction produced a non-finite coordinate");
  }
  const rounded = Math.fround(
    Math.max(-maximumMagnitude, Math.min(maximumMagnitude, value))
  );
  if (!Number.isFinite(rounded)) {
    throw new RangeError("Motion correction exceeded the finite float32 range");
  }
  return rounded;
}
function applyTranslation(positions, access, frame, x, y, z, jointCount, maximumMagnitude) {
  for (let joint = 0; joint < jointCount; joint += 1) {
    const offset = positionOffset(frame, joint, jointCount);
    positions[offset] = boundedFloat32(
      positions[offset] + x,
      maximumMagnitude
    );
    positions[offset + 1] = boundedFloat32(
      positions[offset + 1] + y,
      maximumMagnitude
    );
    positions[offset + 2] = boundedFloat32(
      positions[offset + 2] + z,
      maximumMagnitude
    );
  }
  if (access.values !== void 0) {
    const offset = frame * access.components;
    access.values[offset + access.indices[0]] = boundedFloat32(
      access.values[offset + access.indices[0]] + x,
      maximumMagnitude
    );
    access.values[offset + access.indices[1]] = boundedFloat32(
      access.values[offset + access.indices[1]] + y,
      maximumMagnitude
    );
    access.values[offset + access.indices[2]] = boundedFloat32(
      access.values[offset + access.indices[2]] + z,
      maximumMagnitude
    );
  }
}
function constraintTargets(input) {
  const constraints = input.constraints ?? [];
  if (constraints.length === 0) return void 0;
  const manifest = input.constraintManifest;
  if (manifest === void 0) {
    throw new TypeError(
      "Model metadata is required to decode normalized constraints"
    );
  }
  const rootSlice = manifest.motion_layout?.root_pos;
  const stats = manifest.stats?.motion;
  if (rootSlice === void 0 || rootSlice[1] - rootSlice[0] < 3) {
    throw new TypeError("The model does not expose a 3D root-position slice");
  }
  if (stats === void 0 || stats.mean.length < rootSlice[0] + 3 || stats.normalization_denominator.length < rootSlice[0] + 3) {
    throw new TypeError("The model has incomplete root normalization statistics");
  }
  const values = new Float64Array(input.frameCount * 3);
  const present = new Uint8Array(input.frameCount * 3);
  const exact = new Uint8Array(input.frameCount * 3);
  const priorities = new Uint32Array(input.frameCount * 3);
  const constrainedFrames = new Uint8Array(input.frameCount);
  const frameOffset = safeInteger(
    input.frameOffset,
    0,
    "Frame offset",
    0,
    Number.MAX_SAFE_INTEGER
  );
  constraints.forEach((constraint, constraintIndex) => {
    if (constraint.values.length !== manifest.dimensions.motion_dim || constraint.mask.length !== manifest.dimensions.motion_dim) {
      throw new RangeError(
        `Constraint ${constraint.id} does not match the model motion dimension`
      );
    }
    const absoluteEnd = constraint.endFrame ?? constraint.frame;
    if (!Number.isSafeInteger(constraint.frame) || !Number.isSafeInteger(absoluteEnd) || constraint.frame < 0 || absoluteEnd < constraint.frame) {
      throw new RangeError(`Constraint ${constraint.id} has invalid frame bounds`);
    }
    for (let feature = 0; feature < constraint.values.length; feature += 1) {
      if (!Number.isFinite(constraint.values[feature]) || !Number.isFinite(constraint.mask[feature])) {
        throw new RangeError(`Constraint ${constraint.id} contains non-finite data`);
      }
    }
    const first = Math.max(0, constraint.frame - frameOffset);
    const last = Math.min(
      input.frameCount - 1,
      absoluteEnd - frameOffset
    );
    if (last < first) return;
    const priority = (constraint.kind === "full-body" ? 2 : 1) * (constraints.length + 1) + constraintIndex + 1;
    for (let frame = first; frame <= last; frame += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const feature = rootSlice[0] + axis;
        if (constraint.mask[feature] <= 0.5) continue;
        const targetOffset = frame * 3 + axis;
        if (priority < priorities[targetOffset]) continue;
        const raw = constraint.values[feature] * stats.normalization_denominator[feature] + stats.mean[feature];
        if (!Number.isFinite(raw)) {
          throw new RangeError(
            `Constraint ${constraint.id} decodes to a non-finite root target`
          );
        }
        values[targetOffset] = raw;
        present[targetOffset] = 1;
        exact[targetOffset] = constraint.kind === "full-body" ? 1 : 0;
        priorities[targetOffset] = priority;
        constrainedFrames[frame] = 1;
      }
    }
  });
  return { values, present, exact, constrainedFrames };
}
function rootCorrections(positions, access, input, targets, options) {
  const correction = new Float64Array(input.frameCount * 3);
  if (targets === void 0) return correction;
  const anchors = new Float64Array(input.frameCount * 3);
  const anchorPresent = new Uint8Array(input.frameCount * 3);
  for (let frame = 0; frame < input.frameCount; frame += 1) {
    const offset = frame * 3;
    let deltaX = 0;
    let deltaZ = 0;
    const hasX = targets.present[offset] === 1;
    const hasZ = targets.present[offset + 2] === 1;
    if (hasX) {
      deltaX = targets.values[offset] - rootValue(positions, access, frame, 0, input.jointCount);
    }
    if (hasZ) {
      deltaZ = targets.values[offset + 2] - rootValue(positions, access, frame, 2, input.jointCount);
    }
    if (hasX || hasZ) {
      const exact = hasX && targets.exact[offset] === 1 || hasZ && targets.exact[offset + 2] === 1;
      const margin = exact ? 0 : options.rootMargin;
      const distance = Math.hypot(deltaX, deltaZ);
      const scale = distance <= margin || distance === 0 ? 0 : (distance - margin) / distance;
      const [boundedX, boundedZ] = clampMagnitude(
        deltaX * scale,
        deltaZ * scale,
        options.maxRootCorrection
      );
      if (hasX) {
        anchors[offset] = boundedX;
        anchorPresent[offset] = 1;
      }
      if (hasZ) {
        anchors[offset + 2] = boundedZ;
        anchorPresent[offset + 2] = 1;
      }
    }
    if (targets.present[offset + 1] === 1) {
      const delta = targets.values[offset + 1] - rootValue(positions, access, frame, 1, input.jointCount);
      anchors[offset + 1] = Math.max(
        -options.maxRootCorrection,
        Math.min(options.maxRootCorrection, delta)
      );
      anchorPresent[offset + 1] = 1;
    }
  }
  for (let axis = 0; axis < 3; axis += 1) {
    const frames = [];
    for (let frame = 0; frame < input.frameCount; frame += 1) {
      if (anchorPresent[frame * 3 + axis] === 1) frames.push(frame);
    }
    if (frames.length === 0) continue;
    const first = frames[0];
    const firstValue = anchors[first * 3 + axis];
    const fadeStart = Math.max(0, first - options.constraintBlendFrames);
    for (let frame = fadeStart; frame <= first; frame += 1) {
      const alpha = first === fadeStart ? 1 : (frame - fadeStart) / (first - fadeStart);
      correction[frame * 3 + axis] = firstValue * alpha;
    }
    for (let index = 0; index < frames.length - 1; index += 1) {
      const start = frames[index];
      const end = frames[index + 1];
      const startValue = anchors[start * 3 + axis];
      const endValue = anchors[end * 3 + axis];
      for (let frame = start; frame <= end; frame += 1) {
        const alpha = end === start ? 1 : (frame - start) / (end - start);
        correction[frame * 3 + axis] = startValue + (endValue - startValue) * alpha;
      }
    }
    const last = frames[frames.length - 1];
    const lastValue = anchors[last * 3 + axis];
    const fadeEnd = Math.min(
      input.frameCount - 1,
      last + options.constraintBlendFrames
    );
    for (let frame = last; frame <= fadeEnd; frame += 1) {
      const alpha = last === fadeEnd ? 1 : (fadeEnd - frame) / (fadeEnd - last);
      correction[frame * 3 + axis] = lastValue * alpha;
    }
  }
  return correction;
}
function contactActive(contacts, frame, channel, threshold) {
  return Number(contacts.values[frame * contacts.channels + channel]) >= threshold;
}
function validateContacts(contacts, input) {
  if (contacts === void 0) return;
  const channels = safeInteger(
    contacts.channels,
    contacts.jointIndices.length,
    "Contact channel count",
    1,
    input.jointCount
  );
  if (contacts.jointIndices.length !== channels) {
    throw new RangeError(
      "Contact joint metadata must contain one joint index per channel"
    );
  }
  validateFiniteTrack(
    contacts.values,
    input.frameCount * channels,
    "Foot contacts",
    Number.MAX_VALUE
  );
  for (const joint of contacts.jointIndices) {
    if (!Number.isSafeInteger(joint) || joint < 0 || joint >= input.jointCount) {
      throw new RangeError(`Contact joint index ${joint} is outside the skeleton`);
    }
  }
}
function footSlidingDistance(positions, input, contacts, threshold) {
  if (contacts === void 0) return { distance: 0, samples: 0 };
  let distance = 0;
  let samples = 0;
  for (let channel = 0; channel < contacts.channels; channel += 1) {
    const joint = contacts.jointIndices[channel];
    for (let frame = 1; frame < input.frameCount; frame += 1) {
      if (!contactActive(contacts, frame - 1, channel, threshold) || !contactActive(contacts, frame, channel, threshold)) {
        continue;
      }
      const previous = positionOffset(frame - 1, joint, input.jointCount);
      const current = positionOffset(frame, joint, input.jointCount);
      distance += Math.hypot(
        positions[current] - positions[previous],
        positions[current + 2] - positions[previous + 2]
      );
      samples += 1;
    }
  }
  return { distance, samples };
}
function projectFootTranslationAtConstraint(proposedX, proposedZ, positions, access, input, targets, options, frame) {
  if (targets === void 0) return [proposedX, proposedZ];
  const offset = frame * 3;
  const hasX = targets.present[offset] === 1;
  const hasZ = targets.present[offset + 2] === 1;
  if (!hasX && !hasZ) return [proposedX, proposedZ];
  const rootX = rootValue(positions, access, frame, 0, input.jointCount);
  const rootZ = rootValue(positions, access, frame, 2, input.jointCount);
  const exact = hasX && targets.exact[offset] === 1 || hasZ && targets.exact[offset + 2] === 1;
  const margin = exact ? 0 : options.rootMargin;
  let candidateX = rootX + proposedX;
  let candidateZ = rootZ + proposedZ;
  if (hasX && hasZ) {
    const targetX = targets.values[offset];
    const targetZ = targets.values[offset + 2];
    const deltaX = candidateX - targetX;
    const deltaZ = candidateZ - targetZ;
    const distance = Math.hypot(deltaX, deltaZ);
    if (distance > margin) {
      const scale = distance === 0 ? 0 : margin / distance;
      candidateX = targetX + deltaX * scale;
      candidateZ = targetZ + deltaZ * scale;
    }
  } else if (hasX) {
    const target = targets.values[offset];
    candidateX = Math.max(target - margin, Math.min(target + margin, candidateX));
  } else {
    const target = targets.values[offset + 2];
    candidateZ = Math.max(target - margin, Math.min(target + margin, candidateZ));
  }
  return [candidateX - rootX, candidateZ - rootZ];
}
function applyFootLocks(positions, access, input, targets, options, translations) {
  const contacts = input.contacts;
  if (contacts === void 0 || options.footLockStrength === 0 || options.maxFootCorrectionPerFrame === 0) {
    return;
  }
  const proposalX = new Float64Array(input.frameCount);
  const proposalZ = new Float64Array(input.frameCount);
  const proposalCount = new Uint16Array(input.frameCount);
  for (let channel = 0; channel < contacts.channels; channel += 1) {
    const joint = contacts.jointIndices[channel];
    let frame = 0;
    while (frame < input.frameCount) {
      if (!contactActive(contacts, frame, channel, options.contactThreshold)) {
        frame += 1;
        continue;
      }
      const start = frame;
      while (frame + 1 < input.frameCount && contactActive(contacts, frame + 1, channel, options.contactThreshold)) {
        frame += 1;
      }
      const end = frame;
      const anchorOffset = positionOffset(start, joint, input.jointCount);
      const anchorX = positions[anchorOffset];
      const anchorZ = positions[anchorOffset + 2];
      for (let runFrame = start; runFrame <= end; runFrame += 1) {
        const offset = positionOffset(runFrame, joint, input.jointCount);
        const ramp = Math.min(
          1,
          (runFrame - start + 1) / options.footLockRampFrames,
          (end - runFrame + 1) / options.footLockRampFrames
        );
        proposalX[runFrame] += (anchorX - positions[offset]) * options.footLockStrength * ramp;
        proposalZ[runFrame] += (anchorZ - positions[offset + 2]) * options.footLockStrength * ramp;
        proposalCount[runFrame] += 1;
      }
      frame += 1;
    }
  }
  for (let frame = 0; frame < input.frameCount; frame += 1) {
    if (proposalCount[frame] === 0) continue;
    let proposedX = proposalX[frame] / proposalCount[frame];
    let proposedZ = proposalZ[frame] / proposalCount[frame];
    [proposedX, proposedZ] = clampMagnitude(
      proposedX,
      proposedZ,
      options.maxFootCorrectionPerFrame
    );
    [proposedX, proposedZ] = projectFootTranslationAtConstraint(
      proposedX,
      proposedZ,
      positions,
      access,
      input,
      targets,
      options,
      frame
    );
    applyTranslation(
      positions,
      access,
      frame,
      proposedX,
      0,
      proposedZ,
      input.jointCount,
      options.maxPositionMagnitude
    );
    translations[frame * 3] = boundedFloat32(
      translations[frame * 3] + proposedX,
      options.maxPositionMagnitude
    );
    translations[frame * 3 + 2] = boundedFloat32(
      translations[frame * 3 + 2] + proposedZ,
      options.maxPositionMagnitude
    );
  }
}
function rootConstraintMeanError(positions, access, input, targets) {
  if (targets === void 0) return 0;
  let sum = 0;
  let count = 0;
  for (let frame = 0; frame < input.frameCount; frame += 1) {
    const offset = frame * 3;
    const hasX = targets.present[offset] === 1;
    const hasY = targets.present[offset + 1] === 1;
    const hasZ = targets.present[offset + 2] === 1;
    if (!hasX && !hasY && !hasZ) continue;
    const dx = hasX ? rootValue(positions, access, frame, 0, input.jointCount) - targets.values[offset] : 0;
    const dy = hasY ? rootValue(positions, access, frame, 1, input.jointCount) - targets.values[offset + 1] : 0;
    const dz = hasZ ? rootValue(positions, access, frame, 2, input.jointCount) - targets.values[offset + 2] : 0;
    sum += Math.hypot(dx, dy, dz);
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}
function postprocessMotion(input, options = {}) {
  const resolved = resolveOptions(options);
  const frameCount = safeInteger(
    input.frameCount,
    0,
    "Frame count",
    1,
    MAX_FRAMES
  );
  const jointCount = safeInteger(
    input.jointCount,
    0,
    "Joint count",
    1,
    MAX_JOINTS
  );
  if (frameCount !== input.frameCount || jointCount !== input.jointCount) {
    throw new RangeError("Motion dimensions must be safe integers");
  }
  validateFiniteTrack(
    input.positions,
    frameCount * jointCount * 3,
    "Joint positions",
    resolved.maxPositionMagnitude
  );
  validateContacts(input.contacts, input);
  const positions = input.positions.slice();
  const access = resolveRootAccess(input, resolved.maxPositionMagnitude);
  const targets = constraintTargets(input);
  const beforeConstraintError = rootConstraintMeanError(
    positions,
    access,
    input,
    targets
  );
  const correction = rootCorrections(
    positions,
    access,
    input,
    targets,
    resolved
  );
  const translations = new Float32Array(frameCount * 3);
  for (let frame = 0; frame < frameCount; frame += 1) {
    const offset = frame * 3;
    const x = correction[offset];
    const y = correction[offset + 1];
    const z = correction[offset + 2];
    applyTranslation(
      positions,
      access,
      frame,
      x,
      y,
      z,
      jointCount,
      resolved.maxPositionMagnitude
    );
    translations[offset] = boundedFloat32(x, resolved.maxPositionMagnitude);
    translations[offset + 1] = boundedFloat32(
      y,
      resolved.maxPositionMagnitude
    );
    translations[offset + 2] = boundedFloat32(
      z,
      resolved.maxPositionMagnitude
    );
  }
  const beforeFootLock = footSlidingDistance(
    positions,
    input,
    input.contacts,
    resolved.contactThreshold
  );
  applyFootLocks(
    positions,
    access,
    input,
    targets,
    resolved,
    translations
  );
  const afterFootLock = footSlidingDistance(
    positions,
    input,
    input.contacts,
    resolved.contactThreshold
  );
  let constrainedFrames = 0;
  if (targets !== void 0) {
    for (const value of targets.constrainedFrames) constrainedFrames += value;
  }
  let maxAppliedTranslation = 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const offset = frame * 3;
    maxAppliedTranslation = Math.max(
      maxAppliedTranslation,
      Math.hypot(
        translations[offset],
        translations[offset + 1],
        translations[offset + 2]
      )
    );
  }
  return {
    positions,
    roots: access.values,
    rootTranslations: translations,
    metrics: {
      rootConstraintFrames: constrainedFrames,
      rootConstraintMeanErrorBefore: beforeConstraintError,
      rootConstraintMeanErrorAfter: rootConstraintMeanError(
        positions,
        access,
        input,
        targets
      ),
      contactSamples: beforeFootLock.samples,
      footSlidingDistanceBefore: beforeFootLock.distance,
      footSlidingDistanceAfter: afterFootLock.distance,
      maxAppliedTranslation
    }
  };
}
export {
  BrowserArdyRuntime,
  clearModelCache,
  fetchModelManifest,
  getWebGpuCapabilities,
  inspectModelCache,
  loadModelAssets,
  markModelCacheComplete,
  modelTransportSize,
  postprocessMotion,
  preferredModelVariant
};
