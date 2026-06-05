export interface ControlMapping {
  controlId: string;
  controlName: string;
  family: string;
  implementation: string;
  evidenceSources: string[];
  status: "implemented" | "partial" | "planned" | "not-applicable";
  responsibleParty: string;
  lastAssessed: string;
  notes: string;
}

export interface SSPDocument {
  systemName: string;
  systemId: string;
  impactLevel: "low" | "moderate" | "high";
  preparedBy: string;
  preparedFor: string;
  date: string;
  version: string;
  controls: ControlMapping[];
  poamItems: POAMItem[];
}

export interface POAMItem {
  id: string;
  controlId: string;
  weakness: string;
  severity: "low" | "moderate" | "high";
  remediationPlan: string;
  scheduledCompletion: string;
  status: "open" | "in-progress" | "closed";
}

export interface EvidenceSource {
  type:
    | "opa-policy"
    | "helm-config"
    | "pipeline-scan"
    | "operator-crd"
    | "kubernetes-resource"
    | "manual";
  name: string;
  description: string;
  reference: string;
}
