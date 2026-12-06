import {readFile, writeFile} from "node:fs/promises";
import path from "node:path";

// 从公开契约仓库与已安装 SDK 重建 provenance/sdk.json；不访问后端私有源码。
const contractRoot = process.env.OPENAPI_SDK_ROOT
  ?? path.resolve("..", "openapi-sdk", "lingya-agents-openapi");

const endpoints = JSON.parse(await readFile(path.join(contractRoot, "openapi/endpoints.json"), "utf8"));
const transports = JSON.parse(await readFile(path.join(contractRoot, "openapi/transports.json"), "utf8"));
const spec = await readFile(path.join(contractRoot, "openapi/lingya-agents-v1.yaml"), "utf8");
const contractVersion = spec.match(/^ {2}version:\s*(\S+)/m)?.[1];
if (!contractVersion) throw new Error("无法从 OpenAPI 文档读取契约版本");
const sdk = JSON.parse(await readFile("node_modules/@lingya-ai/agents-sdk/package.json", "utf8"));

const operations = endpoints.map(endpoint => ({
  operationId: endpoint.operationId,
  group: endpoint.group,
  method: endpoint.method,
  relativePath: endpoint.relativePath,
  response: {
    status: endpoint.response.status,
    mediaType: endpoint.response.mediaType,
    schema: endpoint.response.schema,
    format: endpoint.response.format,
  },
}));

const manifest = {
  package: sdk.name,
  version: sdk.version,
  contract: contractVersion,
  operations,
  websocket: {path: transports.path},
};
await writeFile("provenance/sdk.json", `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`已重建 provenance/sdk.json：SDK ${sdk.version}，契约 ${contractVersion}，${operations.length} 个 HTTP 操作`);
