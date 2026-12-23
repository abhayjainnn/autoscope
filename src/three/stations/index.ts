import type { Kit } from '../kit';
import { casePacker, desk, palletizer, transport, wrapper } from './endOfLine';
import { bench, capper, depalletizer, erector, filler, inspector, labeller, weigher } from './process';
import type { StationModel, StationOptions } from './types';

export * from './types';

/** Technology classes that change how a station looks. Anything else keeps the station's own machine. */
const VISIBLE_TECH: Record<string, StationOptions['type'][]> = {
  cobot_palletizer: ['palletizing'],
  robot_palletizer: ['palletizing', 'depalletizing'],
  layer_palletizer: ['palletizing'],
  cobot_case_packer: ['case_packing'],
  robot_case_packer: ['case_packing'],
  wraparound_packer: ['case_packing', 'case_erecting'],
  semi_case_erector: ['case_erecting'],
  auto_case_erector: ['case_erecting'],
  vision_inspection: ['inspection'],
  checkweigher: ['checkweighing', 'inspection'],
  print_apply: ['labelling'],
  stretch_wrapper: ['stretch_wrapping'],
  conveyor: ['internal_transport'],
  amr_fleet: ['internal_transport'],
  auto_depalletizer: ['depalletizing'],
  digital_qa: ['quality_documentation', 'order_documentation'],
  erp_label_sw: ['order_documentation', 'quality_documentation'],
};

/** Does installing this technology visibly change the station? */
export const techShows = (tech: string | null | undefined, type: StationOptions['type']) => !!tech && (VISIBLE_TECH[tech]?.includes(type) ?? false);

export function buildStation(kit: Kit, opts: StationOptions): StationModel {
  const o: StationOptions = { ...opts, tech: techShows(opts.tech, opts.type) ? opts.tech : null };
  switch (o.type) {
    case 'depalletizing': return depalletizer(kit, o);
    case 'filling': return filler(kit, o);
    case 'capping': return capper(kit, o);
    case 'labelling': return labeller(kit, o);
    case 'inspection': return o.tech === 'checkweigher' ? weigher(kit, o) : inspector(kit, o);
    case 'checkweighing': return weigher(kit, o);
    case 'case_erecting': return erector(kit, o);
    case 'case_packing': return casePacker(kit, o);
    case 'palletizing': return palletizer(kit, o);
    case 'stretch_wrapping': return wrapper(kit, o);
    case 'internal_transport': return transport(kit, o);
    case 'quality_documentation':
    case 'order_documentation': return desk(kit, o);
    default: return bench(kit, o);
  }
}
