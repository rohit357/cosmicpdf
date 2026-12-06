import { PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField, type PDFDocument } from 'pdf-lib';

export type FormValue = string | boolean;
export type FormFieldDescription =
  | { name: string; kind: 'text'; value: string; required: boolean; maxLength?: number }
  | { name: string; kind: 'checkbox'; value: boolean; required: boolean }
  | { name: string; kind: 'choice'; value: string; options: string[]; required: boolean };

export function describeFormFields(document: PDFDocument): FormFieldDescription[] {
  return document.getForm().getFields().flatMap((field): FormFieldDescription[] => {
    if (field.isReadOnly()) return [];
    const name = field.getName();
    const required = field.isRequired();
    if (field instanceof PDFTextField && !field.isRichFormatted() && !field.isFileSelector() &&
        !field.isPassword() && !field.isCombed() && !field.isMultiline()) {
      return [{ name, kind: 'text', value: field.getText() ?? '', required, maxLength: field.getMaxLength() }];
    }
    if (field instanceof PDFCheckBox) return [{ name, kind: 'checkbox', value: field.isChecked(), required }];
    if (field instanceof PDFRadioGroup) return [{ name, kind: 'choice', value: field.getSelected() ?? '', options: field.getOptions(), required }];
    if ((field instanceof PDFDropdown || field instanceof PDFOptionList) && !field.isMultiselect()) {
      return [{ name, kind: 'choice', value: field.getSelected()[0] ?? '', options: field.getOptions(), required }];
    }
    return [];
  });
}

export function fillDocumentFields(document: PDFDocument, values: Readonly<Record<string, FormValue>>) {
  const form = document.getForm();
  const descriptions = describeFormFields(document);
  for (const [name, value] of Object.entries(values)) {
    const description = descriptions.find((field) => field.name === name);
    if (!description) throw new Error('The PDF contains an unsupported field.');
    if (description.required && !value) throw new Error(`Complete the required field “${name}”.`);
    const field = form.getField(name);
    if (field instanceof PDFTextField && description.kind === 'text' && typeof value === 'string') {
      if (description.maxLength !== undefined && value.length > description.maxLength) throw new Error(`“${name}” exceeds its length limit.`);
      field.setText(value);
    } else if (field instanceof PDFCheckBox && typeof value === 'boolean') {
      if (value) field.check();
      else field.uncheck();
    } else if ((field instanceof PDFRadioGroup || field instanceof PDFDropdown || field instanceof PDFOptionList) &&
        typeof value === 'string' && description.kind === 'choice') {
      if (value && description.options.includes(value)) field.select(value);
      else if (!value) field.clear();
      else throw new Error(`Choose an available value for “${name}”.`);
    }
  }
  try {
    form.updateFieldAppearances();
  } catch {
    throw new Error('The PDF font could not display a field value. Try characters supported by the document’s form font.');
  }
}
