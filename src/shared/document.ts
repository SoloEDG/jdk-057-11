export type Pointing = { ra: number; dec: number };
export type Receiver = { center: number; span: number; gain: number };
export type Filter = {
  smooth: number;
  notch: boolean;
  threshold: number;
  reference: boolean;
};
export type Complex = { re: number; im: number };
export type ResponseSample = Complex & { sigma: number };
export type DirectionResponse = {
  main: ResponseSample;
  reference: ResponseSample;
};
export type ResponseStatus = {
  recheckedAt: number;
  frequency: number;
  pointing: Pointing;
  target: DirectionResponse;
  ground: DirectionResponse;
  supported: boolean;
  note: string;
};
export type Spectrum = {
  time: number;
  bins: number[];
  main: Complex[];
  reference: Complex[];
  pointing: Pointing;
  receiver: Receiver;
};
export type Observation = {
  id: string;
  start: number;
  end: number;
  rows: Spectrum[];
  pointing: Pointing;
  receiver: Receiver;
  responses: ResponseStatus;
};
export type Candidate = {
  frequency: number;
  strength: number;
  index: number;
  unresolved: boolean;
};
export type Verdict = "celestial" | "terrestrial";
export type UnresolvedBand = {
  startFrequency: number;
  endFrequency: number;
  condition: number;
  reason: string;
};
export type PulseRetention = {
  frequency: number;
  index: number;
  before: number;
  after: number;
  ratio: number;
  predicted: number;
};
export type ReferenceReport = {
  filterVersion: string;
  cancellationDb: number;
  peakCancellationDb: number;
  residual: { min: number; max: number; rms: number };
  unresolvedBands: UnresolvedBand[];
  retention: PulseRetention | null;
  weightMin: number;
  weightMax: number;
  response: ResponseStatus;
};
export type LogEntry = {
  id: string;
  time: number;
  text: string;
  result?: "correct" | "wrong";
  observation?: Observation;
  filter?: Filter;
  filterVersion?: string;
};
export const budgetSeconds = 120;
export const filterVersion = "dual-ref-cancel-v1";
