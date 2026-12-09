import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

export default tseslint.config(
  {
    ignores: [
      'out/**',
      'dist/**',
      'release/**',
      'node_modules/**',
      'resources/**',
      'tests/fixtures/**',
      'probe-electron.cjs',
      '*.config.js',
      '*.config.cjs',
      // Ảnh chụp và dữ liệu thử do các bài kiểm tra tạo ra, không phải mã nguồn.
      '.verify-shots/**',
      '.verify-data/**',
      '.verify-appdata/**',
      '.verify-browser-data/**',
      '.verify-browser-appdata/**',
      '.verify-step1-data/**',
      '.verify-step1-appdata/**',
      '.verify-foreign-chrome/**',
      '.tmp-*/**',
      // Thư mục dữ liệu người dùng (xem .gitignore).
      'DuAn/**',
      'Excel/**',
      'KyNang/**',
      'TrinhDuyet/**',
      'Nhac/**',
      'NhatKy/**',
      'CauHinh/**',
      'DuLieuApp/**',
      'TamThoi/**',
      'CongCu/**',
      'SaoLuu/**',
      'App/**'
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/exhaustive-deps': 'warn'
    }
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        document: 'readonly',
        window: 'readonly',
        URL: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly'
      }
    }
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }]
    }
  }
)
