export { SSPGenerator } from "./generator.js";
export type { SSPOptions } from "./generator.js";

export { DocumentGenerator } from "./services/document.js";
export { EvidenceCollector } from "./services/evidence.js";
export { generateControlMapping } from "./services/control-mapper.js";

export type {
  ControlMapping,
  SSPDocument,
  POAMItem,
  EvidenceSource,
} from "./types.js";
