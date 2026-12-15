import type { EditableModel } from './editor-session';

/** A field of a form as one revision's shapes give it: its name, and whether the form requires a value. */
interface FormField {
  readonly label: string;
  readonly required: boolean;
}

/** The forms of some types in one revision of a set: each type's name, and its fields by path. */
export type RevisionForms = ReadonlyMap<string, { readonly label: string; readonly fields: ReadonlyMap<string, FormField> }>;

/**
 * What a move to another revision of a set changes in one field of a type's form (Req 14.6, PD-16): a field
 * the revision adds or takes out of the form, makes required or optional, or names otherwise. `label` is the
 * field's name in the revision the model moves to, or in the one it leaves for a field taken out; `before` is
 * the name it had, for a field named otherwise.
 */
export interface FormChange {
  readonly type: string;
  readonly typeLabel: string;
  readonly path: string;
  readonly label: string;
  readonly change: 'added' | 'removed' | 'required' | 'optional' | 'relabelled';
  readonly before?: string;
}

/**
 * The types whose forms a move can change for this model: those of its elements, and those the set defines
 * under its address. Both revisions are read for the same types.
 */
export function formTypes(model: EditableModel, namespace: string): string[] {
  const types = new Set(model.contents().elements.map(element => element.typeIri).filter(Boolean));
  for (const type of model.types()) if (type.iri.startsWith(namespace)) types.add(type.iri);
  return [...types].sort();
}

/** The forms of `types` as the revision the model is open on gives them, read by the kernel from its shapes. */
export function readForms(model: EditableModel, types: readonly string[]): RevisionForms {
  return new Map(types.map(type => [type, {
    label: model.labelOf(type),
    fields: new Map(model.inventoryFields(type).map(field => [field.path, { label: field.label, required: field.minCount > 0 }])),
  }]));
}

/**
 * What changes in the forms from the revision a model is on to the one it moves to, by type and then by
 * field name. A type that only one of them has a form for is no change of a form.
 */
export function formChanges(before: RevisionForms, after: RevisionForms): FormChange[] {
  const changes: FormChange[] = [];
  for (const [type, now] of after) {
    const was = before.get(type);
    if (!was) continue;
    const change = (path: string, label: string, kind: FormChange['change'], previous?: string) =>
      changes.push({ type, typeLabel: now.label, path, label, change: kind, ...(previous === undefined ? {} : { before: previous }) });
    for (const [path, field] of now.fields) {
      const old = was.fields.get(path);
      if (!old) change(path, field.label, 'added');
      else {
        if (old.label !== field.label) change(path, field.label, 'relabelled', old.label);
        if (old.required !== field.required) change(path, field.label, field.required ? 'required' : 'optional');
      }
    }
    for (const [path, field] of was.fields) if (!now.fields.has(path)) change(path, field.label, 'removed');
  }
  return changes.sort((left, right) => left.typeLabel.localeCompare(right.typeLabel) || left.type.localeCompare(right.type)
    || left.label.localeCompare(right.label) || left.path.localeCompare(right.path));
}
