-- =====================================================================
-- SIPGAJI - Sistem Informasi Penggajian
-- Skema Database MySQL (MariaDB 10.4+ / MySQL 8+)
-- Engine: InnoDB, Charset: utf8mb4
-- =====================================================================

CREATE DATABASE IF NOT EXISTS payroll
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE payroll;

SET FOREIGN_KEY_CHECKS = 0;

-- ---------------------------------------------------------------------
-- Master: Departemen
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS departments (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code        VARCHAR(10)  NOT NULL,
  name        VARCHAR(100) NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_departments_code (code),
  UNIQUE KEY uq_departments_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Master: Jabatan (gaji pokok)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS positions (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(100)  NOT NULL,
  base_salary  DECIMAL(15,2) NOT NULL DEFAULT 0,
  description  VARCHAR(255)  NOT NULL DEFAULT '',
  is_active    TINYINT(1)    NOT NULL DEFAULT 1,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_positions_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Karyawan
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_code  VARCHAR(20)  NOT NULL,
  full_name      VARCHAR(150) NOT NULL,
  email          VARCHAR(150) NOT NULL,
  phone          VARCHAR(30)  NOT NULL DEFAULT '',
  gender         ENUM('L','P') NOT NULL DEFAULT 'L',
  birth_date     DATE         NULL,
  address        TEXT         NULL,
  department_id  INT UNSIGNED NOT NULL,
  position_id    INT UNSIGNED NOT NULL,
  join_date      DATE         NOT NULL,
  status         ENUM('aktif','nonaktif') NOT NULL DEFAULT 'aktif',
  ptkp_status    VARCHAR(10)  NOT NULL DEFAULT 'TK/0',
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_employees_code (employee_code),
  UNIQUE KEY uq_employees_email (email),
  KEY idx_employees_department (department_id),
  KEY idx_employees_position (position_id),
  KEY idx_employees_status (status),
  CONSTRAINT fk_employees_department FOREIGN KEY (department_id) REFERENCES departments (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_employees_position   FOREIGN KEY (position_id)   REFERENCES positions (id)   ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Pengguna (autentikasi & hak akses)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name           VARCHAR(150) NOT NULL,
  email          VARCHAR(150) NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('admin','hrd','karyawan') NOT NULL DEFAULT 'karyawan',
  is_active      TINYINT(1)   NOT NULL DEFAULT 1,
  employee_id    INT UNSIGNED NULL,
  last_login_at  DATETIME     NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_employee (employee_id),
  CONSTRAINT fk_users_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Master: Komponen Gaji (tunjangan / potongan)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS components (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(120)  NOT NULL,
  type          ENUM('tunjangan','potongan') NOT NULL,
  calc_method   ENUM('nominal','persentase') NOT NULL DEFAULT 'nominal',
  amount        DECIMAL(15,2) NOT NULL DEFAULT 0,
  description   VARCHAR(255)  NOT NULL DEFAULT '',
  is_active     TINYINT(1)    NOT NULL DEFAULT 1,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_components_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Relasi karyawan <-> komponen gaji
CREATE TABLE IF NOT EXISTS employee_components (
  employee_id   INT UNSIGNED NOT NULL,
  component_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (employee_id, component_id),
  CONSTRAINT fk_empcomp_employee  FOREIGN KEY (employee_id)  REFERENCES employees (id)  ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_empcomp_component FOREIGN KEY (component_id) REFERENCES components (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Absensi
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attendance (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id       INT UNSIGNED NOT NULL,
  date              DATE         NOT NULL,
  status            ENUM('hadir','terlambat','izin','sakit','cuti','alpha') NOT NULL,
  check_in          TIME         NULL,
  check_out         TIME         NULL,
  late_minutes      INT UNSIGNED NOT NULL DEFAULT 0,
  overtime_minutes  INT UNSIGNED NOT NULL DEFAULT 0,
  notes             VARCHAR(255) NOT NULL DEFAULT '',
  created_by        INT UNSIGNED NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attendance_employee_date (employee_id, date),
  KEY idx_attendance_date (date),
  CONSTRAINT fk_attendance_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_attendance_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Cuti / Izin online
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS leave_requests (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id     INT UNSIGNED NOT NULL,
  leave_type      ENUM('cuti','izin','sakit') NOT NULL DEFAULT 'cuti',
  start_date      DATE         NOT NULL,
  end_date        DATE         NOT NULL,
  days            INT UNSIGNED NOT NULL DEFAULT 1,
  reason          TEXT         NULL,
  status          ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
  reviewed_by     INT UNSIGNED NULL,
  reviewed_at     DATETIME     NULL,
  review_notes    VARCHAR(255) NOT NULL DEFAULT '',
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_leave_employee (employee_id),
  KEY idx_leave_status (status),
  CONSTRAINT fk_leave_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_leave_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Saldo / kuota cuti tahunan per karyawan
CREATE TABLE IF NOT EXISTS leave_balances (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id  INT UNSIGNED NOT NULL,
  year         SMALLINT UNSIGNED NOT NULL,
  quota        INT UNSIGNED NOT NULL DEFAULT 12,
  used         INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_leave_balance (employee_id, year),
  CONSTRAINT fk_leave_balance_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Penggajian
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payrolls (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  period_month   TINYINT UNSIGNED NOT NULL,
  period_year    SMALLINT UNSIGNED NOT NULL,
  status         ENUM('draft','final','paid') NOT NULL DEFAULT 'draft',
  notes          VARCHAR(255) NOT NULL DEFAULT '',
  created_by     INT UNSIGNED NULL,
  finalized_by   INT UNSIGNED NULL,
  paid_by        INT UNSIGNED NULL,
  finalized_at   DATETIME NULL,
  paid_at        DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_period (period_month, period_year),
  CONSTRAINT fk_payroll_created_by   FOREIGN KEY (created_by)   REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_payroll_finalized_by FOREIGN KEY (finalized_by) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_payroll_paid_by      FOREIGN KEY (paid_by)      REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payroll_items (
  id                     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  payroll_id             INT UNSIGNED NOT NULL,
  employee_id            INT UNSIGNED NOT NULL,
  employee_code          VARCHAR(20)  NOT NULL,
  employee_name          VARCHAR(150) NOT NULL,
  position_name          VARCHAR(100) NOT NULL,
  department_name        VARCHAR(100) NOT NULL,
  base_salary            DECIMAL(15,2) NOT NULL DEFAULT 0,
  present_days           INT UNSIGNED NOT NULL DEFAULT 0,
  late_days              INT UNSIGNED NOT NULL DEFAULT 0,
  absent_days            INT UNSIGNED NOT NULL DEFAULT 0,
  paid_leave_days        INT UNSIGNED NOT NULL DEFAULT 0,
  overtime_minutes       INT UNSIGNED NOT NULL DEFAULT 0,
  fixed_allowance_total  DECIMAL(15,2) NOT NULL DEFAULT 0,
  bonus_total            DECIMAL(15,2) NOT NULL DEFAULT 0,
  overtime_pay           DECIMAL(15,2) NOT NULL DEFAULT 0,
  gross_salary           DECIMAL(15,2) NOT NULL DEFAULT 0,
  alpha_deduction        DECIMAL(15,2) NOT NULL DEFAULT 0,
  late_deduction         DECIMAL(15,2) NOT NULL DEFAULT 0,
  fixed_deduction_total  DECIMAL(15,2) NOT NULL DEFAULT 0,
  pph21_deduction        DECIMAL(15,2) NOT NULL DEFAULT 0,
  total_deductions       DECIMAL(15,2) NOT NULL DEFAULT 0,
  net_salary             DECIMAL(15,2) NOT NULL DEFAULT 0,
  slip_number            VARCHAR(40) NULL,
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_item (payroll_id, employee_id),
  UNIQUE KEY uq_slip_number (slip_number),
  KEY idx_payroll_item_employee (employee_id),
  CONSTRAINT fk_payroll_item_payroll  FOREIGN KEY (payroll_id)  REFERENCES payrolls (id)  ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_payroll_item_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payroll_item_details (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  payroll_item_id  INT UNSIGNED NOT NULL,
  category         VARCHAR(30)  NOT NULL,
  label            VARCHAR(150) NOT NULL,
  amount           DECIMAL(15,2) NOT NULL DEFAULT 0,
  sort_order       INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_item_details_item (payroll_item_id),
  CONSTRAINT fk_item_details_item FOREIGN KEY (payroll_item_id) REFERENCES payroll_items (id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payroll_bonuses (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  payroll_id    INT UNSIGNED NOT NULL,
  employee_id   INT UNSIGNED NOT NULL,
  description   VARCHAR(150) NOT NULL,
  amount        DECIMAL(15,2) NOT NULL,
  created_by    INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_bonus_payroll_employee (payroll_id, employee_id),
  CONSTRAINT fk_bonus_payroll  FOREIGN KEY (payroll_id)  REFERENCES payrolls (id)  ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_bonus_employee FOREIGN KEY (employee_id) REFERENCES employees (id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_bonus_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Pengaturan sistem (key-value) + riwayat perubahan
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settings (
  setting_key   VARCHAR(100) NOT NULL,
  setting_value TEXT         NOT NULL,
  updated_by    INT UNSIGNED NULL,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key),
  CONSTRAINT fk_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings_history (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  setting_key   VARCHAR(100) NOT NULL,
  old_value     TEXT NULL,
  new_value     TEXT NULL,
  changed_by    INT UNSIGNED NULL,
  changed_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_settings_history_key (setting_key),
  CONSTRAINT fk_settings_history_user FOREIGN KEY (changed_by) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Audit log aktivitas
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NULL,
  user_name    VARCHAR(150) NOT NULL DEFAULT '',
  user_role    VARCHAR(20)  NOT NULL DEFAULT '',
  action       VARCHAR(80)  NOT NULL,
  entity       VARCHAR(50)  NOT NULL DEFAULT '',
  entity_id    VARCHAR(40)  NOT NULL DEFAULT '',
  description  VARCHAR(255) NOT NULL DEFAULT '',
  ip_address   VARCHAR(45)  NOT NULL DEFAULT '',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_created (created_at),
  KEY idx_audit_user (user_id),
  KEY idx_audit_action (action),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
