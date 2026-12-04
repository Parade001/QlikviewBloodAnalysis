import type { AssociativeColor, BiSkin } from '../bi-core/types';

export interface SkinPalette {
  panelHeader: string;
  panelBorder: string;
  subViewBtnActive: string;
  subViewBtnIdle: string;
  headingText: string;
  tabActive: string;
  tabIdle: string;
  selectedCell: string;
  possibleCell: string;
  excludedCell: string;
  tableHeaderBg: string;
  subtotalRowBg: string;
}

const CLASSIC_RED_PALETTE: SkinPalette = {
  panelHeader: 'bg-[#DC0000] text-white font-semibold',
  panelBorder: 'border border-[#DC0000]/70 bg-white',
  subViewBtnActive: 'bg-[#990000] text-white border border-[#7F0000] font-semibold',
  subViewBtnIdle: 'bg-[#DC0000] text-white hover:bg-[#B80000] border border-[#B80000] font-medium',
  headingText: 'text-[#DC0000]',
  tabActive: 'bg-white text-slate-900 border-t-2 border-t-[#DC0000] border-x border-slate-300 font-semibold',
  tabIdle: 'bg-slate-100 text-slate-700 hover:bg-white border border-transparent hover:border-slate-200',
  selectedCell: 'bg-[#22C55E] text-slate-950 font-semibold',
  possibleCell: 'bg-white text-slate-900 hover:bg-slate-50',
  excludedCell: 'bg-[#D1D5DB] text-slate-600 hover:bg-slate-300',
  tableHeaderBg: 'bg-slate-100 text-slate-900 border-b border-slate-300',
  subtotalRowBg: 'bg-slate-50 font-semibold text-slate-900',
};

const MODERN_SLATE_PALETTE: SkinPalette = {
  panelHeader: 'bg-slate-800 text-white font-semibold',
  panelBorder: 'border border-slate-200 bg-white',
  subViewBtnActive: 'bg-blue-700 text-white border border-blue-800 font-semibold',
  subViewBtnIdle: 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-300 font-medium',
  headingText: 'text-slate-900',
  tabActive: 'bg-white text-blue-700 border-t-2 border-t-blue-700 border-x border-slate-200 font-semibold',
  tabIdle: 'bg-slate-100 text-slate-600 hover:bg-white hover:text-slate-900 border border-transparent',
  selectedCell: 'bg-emerald-500 text-white font-semibold',
  possibleCell: 'bg-white text-slate-900 hover:bg-blue-50/50',
  excludedCell: 'bg-slate-200 text-slate-500 hover:bg-slate-300/80',
  tableHeaderBg: 'bg-slate-50 text-slate-900 border-b border-slate-200',
  subtotalRowBg: 'bg-slate-50/90 font-semibold text-slate-900',
};

export function getSkinPalette(skin: BiSkin): SkinPalette {
  return skin === 'classic-red' ? CLASSIC_RED_PALETTE : MODERN_SLATE_PALETTE;
}

export function getAssociativeCellClass(state: AssociativeColor, skin: BiSkin): string {
  const p = getSkinPalette(skin);
  if (state === 'selected') return p.selectedCell;
  if (state === 'possible') return p.possibleCell;
  return p.excludedCell;
}
