import re
from io import BytesIO

from docx import Document as WordDocument
from django.core.files.base import ContentFile
from django.utils.text import slugify

from .models import DocumentActivity, GeneratedDocument


PLACEHOLDER = re.compile(r'{{\s*([A-Za-z][A-Za-z0-9_.-]*)\s*}}')


def iter_paragraphs(container):
    for paragraph in getattr(container, 'paragraphs', []):
        yield paragraph
    for table in getattr(container, 'tables', []):
        for row in table.rows:
            for cell in row.cells:
                yield from iter_paragraphs(cell)


def all_document_paragraphs(document):
    yield from iter_paragraphs(document)
    for section in document.sections:
        for part in (section.header, section.footer, section.first_page_header,
                     section.first_page_footer, section.even_page_header,
                     section.even_page_footer):
            yield from iter_paragraphs(part)


def discover_fields(file_obj):
    file_obj.seek(0)
    document = WordDocument(file_obj)
    fields = []
    seen = set()
    for paragraph in all_document_paragraphs(document):
        for match in PLACEHOLDER.finditer(paragraph.text):
            key = match.group(1)
            if key not in seen:
                seen.add(key)
                fields.append({
                    'key': key,
                    'label': key.replace('_', ' ').replace('.', ' ').title(),
                    'required': True,
                    'help_text': '',
                })
    file_obj.seek(0)
    return fields


def replace_paragraph(paragraph, values):
    while True:
        combined = ''.join(run.text for run in paragraph.runs)
        match = PLACEHOLDER.search(combined)
        if not match:
            if not paragraph.runs and PLACEHOLDER.search(paragraph.text):
                paragraph.text = PLACEHOLDER.sub(
                    lambda found: str(values.get(found.group(1), found.group(0))),
                    paragraph.text,
                )
            return

        key = match.group(1)
        if key not in values:
            return
        starts = []
        offset = 0
        for run in paragraph.runs:
            starts.append((offset, offset + len(run.text)))
            offset += len(run.text)

        first_index = next(i for i, (start, end) in enumerate(starts)
                           if start <= match.start() < end or (start == end == match.start()))
        last_index = next(i for i, (start, end) in enumerate(starts)
                          if start < match.end() <= end or (start == end == match.end()))
        first_start, _ = starts[first_index]
        last_start, _ = starts[last_index]
        first = paragraph.runs[first_index]
        last = paragraph.runs[last_index]
        prefix = first.text[:match.start() - first_start]
        suffix = last.text[match.end() - last_start:]
        replacement = str(values[key])
        if first_index == last_index:
            first.text = prefix + replacement + suffix
        else:
            first.text = prefix + replacement
            for index in range(first_index + 1, last_index):
                paragraph.runs[index].text = ''
            last.text = suffix


def render_word_template(template, values):
    template.file.open('rb')
    try:
        document = WordDocument(template.file)
    finally:
        template.file.close()

    unresolved = set()
    for paragraph in all_document_paragraphs(document):
        replace_paragraph(paragraph, values)
        unresolved.update(match.group(1) for match in PLACEHOLDER.finditer(paragraph.text))

    if unresolved:
        raise ValueError('Unfilled template fields: ' + ', '.join(sorted(unresolved)))

    output = BytesIO()
    document.save(output)
    return output.getvalue()


def create_generated_document(*, template, values, name, case, user, previous=None):
    content = render_word_template(template, values)
    version = previous.version + 1 if previous else 1
    generated = GeneratedDocument(
        name=name,
        template=template,
        case=case,
        previous_version=previous,
        version=version,
        values=values,
        created_by=user,
    )
    filename = f'{slugify(name) or "document"}-v{version}.docx'
    generated.file.save(filename, ContentFile(content), save=False)
    generated.save()
    DocumentActivity.objects.create(
        document=generated,
        action='generated',
        performed_by=user,
        details={'template_id': template.pk, 'version': version},
    )
    return generated


def generated_word_text(generated):
    generated.file.open('rb')
    try:
        document = WordDocument(generated.file)
    finally:
        generated.file.close()
    return '\n'.join(paragraph.text for paragraph in all_document_paragraphs(document))


def document_quality_issues(generated):
    text = generated_word_text(generated)
    issues = []
    if PLACEHOLDER.search(text):
        issues.append('The document still contains unfilled template placeholders.')
    if not text.strip():
        issues.append('The generated document appears to be empty.')
    return issues
