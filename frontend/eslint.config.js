import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

/** Forbids every import in a folder of src/ that does not start with one of the allowed paths. */
function onlyImports(folder, allowed, message) {
  return {
    files: [`src/${folder}/**`],
    ignores: ['**/*.test.*'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: `^(?!${allowed})`, message }] }],
    },
  }
}

export default defineConfig(
  globalIgnores(['dist']),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  // The parts of the DAW and what each may import, as docs/architecture.md describes. Tests are
  // free to import what they need.
  onlyImports('domain', '\\./', 'domain/ is plain TypeScript and imports nothing outside itself.'),
  onlyImports('audio', '\\./|(\\.\\./)+domain/', 'audio/ imports only from domain/.'),
  onlyImports(
    'storage',
    '\\./|(\\.\\./)+domain/|(\\.\\./)+api$',
    'storage/ imports only from domain/ and api.ts.',
  ),
  {
    files: ['src/studio/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '/audio/(?!engine$)',
              message:
                'studio/ knows only the interface in audio/engine. The page passes the rest in.',
            },
            {
              regex: '/storage/(?!projectRepository$|draftStore$)',
              message:
                'studio/ knows only the interfaces in storage/. The page passes the rest in.',
            },
            {
              regex: '^(\\.\\./)+api$',
              message: 'studio/ sends no requests itself. That is up to storage/.',
            },
          ],
        },
      ],
    },
  },
)
