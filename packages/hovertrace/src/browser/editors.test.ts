import assert from 'node:assert/strict'
import test from 'node:test'
import { configuredEditor, editorUrl } from './editors.ts'

test('builds a link that opens the file at the line in each editor', () => {
  const file = '/Users/ana/my app/page.tsx'
  assert.equal(editorUrl('vscode', file, 12), 'vscode://file/Users/ana/my%20app/page.tsx:12')
  assert.equal(editorUrl('cursor', file, 12), 'cursor://file/Users/ana/my%20app/page.tsx:12')
  assert.equal(editorUrl('windsurf', file, 12), 'windsurf://file/Users/ana/my%20app/page.tsx:12')
  assert.equal(editorUrl('zed', file, 12), 'zed://file/Users/ana/my%20app/page.tsx:12')
  assert.equal(editorUrl('webstorm', file, 12), 'webstorm://open?file=%2FUsers%2Fana%2Fmy%20app%2Fpage.tsx&line=12')
  assert.equal(editorUrl('intellij', file, 12), 'idea://open?file=%2FUsers%2Fana%2Fmy%20app%2Fpage.tsx&line=12')
  assert.equal(editorUrl('vscode', 'C:\\app\\page.tsx', 3), 'vscode://file/C:/app/page.tsx:3')
})

test('accepts editor names in any case and ignores unknown ones', (context) => {
  const warn = context.mock.method(console, 'warn', () => {})
  assert.equal(configuredEditor(' Cursor ', 'test'), 'cursor')
  assert.equal(configuredEditor('', 'test'), undefined)
  assert.equal(configuredEditor(undefined, 'test'), undefined)
  assert.equal(configuredEditor('notepad', 'test'), undefined)
  assert.equal(warn.mock.callCount(), 1)
})
