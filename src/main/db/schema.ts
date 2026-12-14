export const SCHEMA_VERSION = 3

/**
 * Các cột được thêm sau phiên bản đầu. Mỗi lần mở app sẽ kiểm tra bảng thật
 * (PRAGMA table_info) rồi chỉ thêm cột còn thiếu, nên dữ liệu cũ không mất.
 */
export const COLUMN_MIGRATIONS: Array<{ table: string; column: string; ddl: string }> = [
  { table: 'projects', column: 'rel_dir', ddl: 'ALTER TABLE projects ADD COLUMN rel_dir TEXT' },
  { table: 'projects', column: 'day_key', ddl: 'ALTER TABLE projects ADD COLUMN day_key TEXT' },
  { table: 'projects', column: 'gem_state', ddl: "ALTER TABLE projects ADD COLUMN gem_state TEXT NOT NULL DEFAULT 'chua'" },
  { table: 'projects', column: 'gem_message', ddl: 'ALTER TABLE projects ADD COLUMN gem_message TEXT' },
  { table: 'scenes', column: 'gem_prompt', ddl: 'ALTER TABLE scenes ADD COLUMN gem_prompt TEXT' },
  { table: 'scenes', column: 'gem_images', ddl: 'ALTER TABLE scenes ADD COLUMN gem_images TEXT' },
  { table: 'scenes', column: 'gem_name', ddl: 'ALTER TABLE scenes ADD COLUMN gem_name TEXT' },
  { table: 'scenes', column: 'gem_angle', ddl: 'ALTER TABLE scenes ADD COLUMN gem_angle TEXT' },
  { table: 'scenes', column: 'product_image_path', ddl: 'ALTER TABLE scenes ADD COLUMN product_image_path TEXT' },
  { table: 'scenes', column: 'flow_status', ddl: "ALTER TABLE scenes ADD COLUMN flow_status TEXT NOT NULL DEFAULT 'chua'" },
  { table: 'scenes', column: 'flow_images', ddl: 'ALTER TABLE scenes ADD COLUMN flow_images TEXT' },
  { table: 'scenes', column: 'flow_images_prev', ddl: 'ALTER TABLE scenes ADD COLUMN flow_images_prev TEXT' },
  { table: 'scenes', column: 'flow_note', ddl: 'ALTER TABLE scenes ADD COLUMN flow_note TEXT' },
  { table: 'projects', column: 'video_state', ddl: "ALTER TABLE projects ADD COLUMN video_state TEXT NOT NULL DEFAULT 'chua'" },
  { table: 'projects', column: 'video_message', ddl: 'ALTER TABLE projects ADD COLUMN video_message TEXT' },
  { table: 'scenes', column: 'logo_status', ddl: "ALTER TABLE scenes ADD COLUMN logo_status TEXT NOT NULL DEFAULT 'chua'" },
  { table: 'scenes', column: 'logo_image_path', ddl: 'ALTER TABLE scenes ADD COLUMN logo_image_path TEXT' },
  { table: 'scenes', column: 'logo_note', ddl: 'ALTER TABLE scenes ADD COLUMN logo_note TEXT' },
  { table: 'scenes', column: 'logo_chosen', ddl: "ALTER TABLE scenes ADD COLUMN logo_chosen INTEGER NOT NULL DEFAULT 0" }
]

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  step_current INTEGER NOT NULL DEFAULT 1,
  step_status TEXT NOT NULL DEFAULT '[0,0,0,0,0,0,0,0]',
  order_locked INTEGER NOT NULL DEFAULT 0,
  product_name TEXT,
  product_info TEXT,
  caption TEXT,
  hashtags TEXT,
  source_url TEXT,
  template_id TEXT,
  excel_file TEXT,
  excel_row INTEGER,
  exported_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  rel_dir TEXT,
  day_key TEXT,
  gem_state TEXT NOT NULL DEFAULT 'chua',
  gem_message TEXT,
  video_state TEXT NOT NULL DEFAULT 'chua',
  video_message TEXT
);

CREATE TABLE IF NOT EXISTS scenes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  t_start REAL,
  t_end REAL,
  thumb_path TEXT,
  dup_of TEXT,
  dup_count INTEGER DEFAULT 0,
  selected INTEGER DEFAULT 1,
  prompt_image TEXT,
  prompt_image_edited INTEGER DEFAULT 0,
  prompt_video TEXT,
  prompt_video_edited INTEGER DEFAULT 0,
  gem_prompt TEXT,
  gem_images TEXT,
  gem_name TEXT,
  gem_angle TEXT,
  product_image_path TEXT,
  flow_status TEXT NOT NULL DEFAULT 'chua',
  flow_images TEXT,
  flow_images_prev TEXT,
  flow_note TEXT,
  logo_status TEXT NOT NULL DEFAULT 'chua',
  logo_image_path TEXT,
  logo_note TEXT,
  logo_chosen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_scenes_project ON scenes(project_id, idx);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  version INTEGER NOT NULL,
  path TEXT NOT NULL,
  w INTEGER,
  h INTEGER,
  dur REAL,
  chosen INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assets_scene ON assets(scene_id, kind);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  service TEXT NOT NULL,
  label TEXT NOT NULL,
  logged_in INTEGER DEFAULT 0,
  is_pro INTEGER DEFAULT 0,
  proxy TEXT,
  quota_used INTEGER DEFAULT 0,
  quota_day TEXT,
  profile_dir TEXT NOT NULL,
  session_count INTEGER DEFAULT 1,
  breaker_until INTEGER,
  fail_streak INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_label ON accounts(service, label);

CREATE TABLE IF NOT EXISTS lanes (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  session_no INTEGER NOT NULL,
  profile_dir TEXT NOT NULL,
  status TEXT DEFAULT 'ranh',
  running INTEGER DEFAULT 0,
  max_running INTEGER DEFAULT 4,
  credits INTEGER,
  cooldown_until INTEGER,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS browser_sessions (
  id TEXT PRIMARY KEY,
  lane_id TEXT,
  account_id TEXT,
  service TEXT,
  label TEXT,
  pid INTEGER,
  port INTEGER,
  profile_dir TEXT NOT NULL,
  opened_at INTEGER,
  keep_open INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  project_id TEXT,
  scene_id TEXT,
  account_id TEXT,
  lane_id TEXT,
  status TEXT NOT NULL,
  progress REAL DEFAULT 0,
  step TEXT,
  attempt INTEGER DEFAULT 0,
  error_code TEXT,
  error_msg TEXT,
  shot_path TEXT,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, type);

CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  group_name TEXT NOT NULL,
  gem_url TEXT,
  account_id TEXT,
  start_command TEXT NOT NULL DEFAULT 'bắt đầu phân tích',
  body_md TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  gem_status TEXT NOT NULL DEFAULT 'unknown',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS skill_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  skill_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  body_md TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS undo_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  command_json TEXT NOT NULL,
  inverse_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS attention (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  service TEXT,
  action_label TEXT,
  action_kind TEXT,
  project_id TEXT,
  created_at INTEGER NOT NULL,
  read INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_projects_updated
AFTER UPDATE ON projects
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE projects SET updated_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE id = NEW.id;
END;
`
