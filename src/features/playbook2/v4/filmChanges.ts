import { rulesByKind, starter, type FilmOption, type StaffInstallPolicy } from '../../../football-core/filmInstall';

// Wording belongs to the exact call. An unchanged option keeps both languages,
// including wording on other rules in the same preset.
export function withPreset(policy: StaffInstallPolicy, index: number, visible = policy) {
  const next = starter(policy.kind, index);
  for (const [key, option] of Object.entries(policy.install_options)) {
    const choice = next.install_options[key].selected;
    // A matching install answer stays inherited, even after switching examples.
    if (option.selected === choice || visible.install_options[key].selected === choice) next.install_options[key] = option;
  }
  return next;
}

const languages = [
  ['custom_cue_en', 'English', 'en'],
  ['custom_cue_es', 'Spanish', 'es'],
] as const;

function cueChanges(before: FilmOption, after: FilmOption) {
  return languages.flatMap(([key, label, lang]) =>
    before[key] === after[key] ? [] : [{ label, lang, before: before[key], after: after[key] }]);
}

export function filmChanges(before: StaffInstallPolicy, after: StaffInstallPolicy) {
  return rulesByKind[before.kind].flatMap(rule => {
    const from = before.install_options[rule.key];
    const to = after.install_options[rule.key];
    const cues = cueChanges(from, to);
    if (from.selected === to.selected && !cues.length) return [];
    const name = (id: string | null) => rule.options.find(option => option.id === id)?.label ?? 'Coach choice needed';
    return [{
      label: rule.label,
      call: from.selected === to.selected ? undefined : { before: name(from.selected), after: name(to.selected) },
      cues,
    }];
  });
}
