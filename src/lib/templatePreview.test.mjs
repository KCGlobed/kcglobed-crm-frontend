// node --experimental-strip-types --test src/lib/templatePreview.test.mjs  (npm test)
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { emailText, templatePreview } from './templatePreview.ts'

const LABELS = { first_name: 'First name', city: 'City', counsellor_name: 'Counsellor name' }
const label = (f) => LABELS[f]

describe('templatePreview: WhatsApp', () => {
  test('marks each {{n}} with what fills it: a lead field or typed text', () => {
    assert.deepEqual(templatePreview('Hi {{1}}, see you in {{2}}!', ['{first_name}', 'Pune'], 'whatsapp', label), [
      { kind: 'text', text: 'Hi ' },
      { kind: 'field', label: 'First name', slot: 0 },
      { kind: 'text', text: ', see you in ' },
      { kind: 'typed', text: 'Pune', slot: 1 },
      { kind: 'text', text: '!' },
    ])
  })

  test('goes by the number in {{n}}, not by position', () => {
    const parts = templatePreview('{{2}} and {{1}}', ['{first_name}', '{city}'], 'whatsapp', label)
    assert.deepEqual(parts[0], { kind: 'field', label: 'City', slot: 1 })
    assert.deepEqual(parts[2], { kind: 'field', label: 'First name', slot: 0 })
  })

  test('a variable without a value shows its marker as missing', () => {
    assert.deepEqual(templatePreview('Hi {{1}}', ['  '], 'whatsapp', label)[1], { kind: 'missing', marker: '{{1}}', slot: 0 })
    assert.deepEqual(templatePreview('Hi {{1}}', [], 'whatsapp', label)[1], { kind: 'missing', marker: '{{1}}', slot: 0 })
  })

  test('an unknown lead field keeps its raw name', () => {
    assert.deepEqual(templatePreview('{{1}}', ['{custom_x}'], 'whatsapp', label), [{ kind: 'field', label: 'custom_x', slot: 0 }])
  })
})

describe('templatePreview: SMS', () => {
  test('DLT markers fill in order, whatever their tag', () => {
    assert.deepEqual(templatePreview('Dear {#var#}, call {#num#}', ['{first_name}', '9876543210'], 'sms', label), [
      { kind: 'text', text: 'Dear ' },
      { kind: 'field', label: 'First name', slot: 0 },
      { kind: 'text', text: ', call ' },
      { kind: 'typed', text: '9876543210', slot: 1 },
    ])
  })

  test('{field} tokens written into the body show as lead fields, without using a variable', () => {
    assert.deepEqual(templatePreview('Hi {first_name}, {#var#}', ['{city}'], 'sms', label), [
      { kind: 'text', text: 'Hi ' },
      { kind: 'field', label: 'First name' },
      { kind: 'text', text: ', ' },
      { kind: 'field', label: 'City', slot: 0 },
    ])
  })

  test('braces that are not a known field stay plain text', () => {
    assert.deepEqual(templatePreview('Ref {lead_ref} ok', [], 'sms', label), [{ kind: 'text', text: 'Ref {lead_ref} ok' }])
  })

  test('a body without markers is one text part; an empty body is nothing', () => {
    assert.deepEqual(templatePreview('Thanks!', [], 'sms', label), [{ kind: 'text', text: 'Thanks!' }])
    assert.deepEqual(templatePreview('', [], 'sms', label), [])
  })
})

describe('templatePreview: email', () => {
  test('only {field} tokens are marked', () => {
    assert.deepEqual(templatePreview('Dear {counsellor_name}, {{1}}', [], 'email', label), [
      { kind: 'text', text: 'Dear ' },
      { kind: 'field', label: 'Counsellor name' },
      { kind: 'text', text: ', {{1}}' },
    ])
  })
})

describe('emailText', () => {
  test('keeps paragraph and line breaks, drops tags', () => {
    assert.equal(emailText('<p>Hello <b>there</b></p><p>Line 1<br>Line 2</p>'), 'Hello there\nLine 1\nLine 2')
  })

  test('decodes the common entities and lists items', () => {
    assert.equal(emailText('<ul><li>Fees &amp; dates</li><li>A&nbsp;B</li></ul>'), '• Fees & dates\n• A B')
  })

  test('drops style blocks and squeezes blank lines', () => {
    assert.equal(emailText('<style>p{color:red}</style><p>One</p><br><br><br><p>Two</p>'), 'One\n\nTwo')
  })
})
