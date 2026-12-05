import type {
  Complex,
  Observation,
  Pointing,
  Receiver,
  Spectrum,
} from "../../../shared/document";
import { binCount, frequencyAt } from "../../../shared/frequency";
import { angularDistance } from "../../scan";
import { recheckResponses, nominalResponses, rotate, add, mul, c } from "../../../shared/complex";
import { complexNoise, groundEnvelope, noise, radioSources } from "../model/sources";

function sourceAmplitude(
  source: (typeof radioSources)[number],
  frequency: number,
  time: number,
  pointing: Pointing,
  receiver: Receiver,
) {
  const attenuation = source.terrestrial
    ? 1
    : Math.exp(-Math.pow(angularDistance(pointing, source.pointing) / 13, 2));
  const phase = source.period ? (time % source.period) / source.period : 0.15;
  const pulse = source.period ? 0.08 + 4 * Math.exp(-Math.pow((phase - 0.3) / 0.13, 2)) : 2;
  const width = Math.max(0.012, receiver.span / binCount);
  return (
    pulse *
    attenuation *
    Math.exp(-Math.pow((frequency - source.frequency - source.drift * time) / width, 2))
  );
}

const sourcePhase = [0.6, -1.1, 2.0];

function complexRows(
  frequency: number,
  time: number,
  pointing: Pointing,
  receiver: Receiver,
): { main: Complex; reference: Complex } {
  const responses = nominalResponses(frequency);
  let main: Complex = c(0.3);
  let reference: Complex = c(0.3);
  radioSources.forEach((source, sourceIndex) => {
    let amplitude = sourceAmplitude(source, frequency, time, pointing, receiver);
    if (source.terrestrial) amplitude *= groundEnvelope(time);
    const wave = rotate(c(amplitude), sourcePhase[sourceIndex]);
    const direction = source.terrestrial ? responses.ground : responses.target;
    main = add(main, mul(wave, direction.main));
    reference = add(reference, mul(wave, direction.reference));
  });
  return {
    main: add(main, complexNoise(time, frequency * 100, 1)),
    reference: add(reference, complexNoise(time, frequency * 100, 2)),
  };
}

export function capture(pointing: Pointing, receiver: Receiver, start: number): Observation {
  const rows: Spectrum[] = Array.from({ length: 16 }, (_, row) => {
    const time = start + (row + 0.5) * 0.25;
    const bins: number[] = [];
    const main: Complex[] = [];
    const reference: Complex[] = [];
    for (let index = 0; index < binCount; index += 1) {
      const frequency = frequencyAt(receiver, index);
      let intensity = 0.5 + noise(time, index) * 0.75;
      for (const source of radioSources) {
        intensity += sourceAmplitude(source, frequency, time, pointing, receiver);
      }
      bins.push(intensity * receiver.gain);
      const channels = complexRows(frequency, time, pointing, receiver);
      main.push(channels.main);
      reference.push(channels.reference);
    }
    return { time, bins, main, reference, pointing: { ...pointing }, receiver: { ...receiver } };
  });
  return {
    id: crypto.randomUUID(),
    start,
    end: start + 4,
    rows,
    pointing: { ...pointing },
    receiver: { ...receiver },
    responses: recheckResponses(receiver, pointing, start + 2),
  };
}
