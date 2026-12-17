/** Stream data model — mirrors backend StreamModel. */

export type StreamType = 'product' | 'steam' | 'air' | 'water' | 'thermal_oil';

export interface StreamProperties {
  prop1?: string;
  prop2?: string;
  prop3?: string;
  prop4?: string;
}

export interface StreamValues {
  val1?: string;
  val2?: string;
  val3?: string;
  val4?: string;
}

export interface Stream {
  name: string;
  type: StreamType;
  properties?: StreamProperties;
  values?: StreamValues;
  stream_values?: Record<string, string>;
  stream_units?: Record<string, string>;
  display_vars?: string[] | null;
  mdot?: string;
  temp_in?: string;
  temp_out?: string;
  cp?: string;
  /** Where the stream came from when a standard process model made it:
   *  the model, its version, which of its streams, and the inputs given;
   *  when the AI added it, also the inputs it assumed, each with why. */
  source_model?: {
    key: string;
    name: string;
    version: string;
    stream: string;
    inputs: Record<string, string>;
    assumed?: Record<string, string>;
  };
  /** Where the stream came from when it describes a waste heat source
   *  reported to the Plattform für Abwärme: the PfA entry, the numbers as
   *  reported, and what was assumed on top (T out, medium …) with why. */
  source_pfa?: {
    id: string;
    company: string;
    site: string;
    town: string;
    source: string;
    reported: Record<string, string>;
    assumed: Record<string, string>;
  };
}
