import dotenv from 'dotenv';
import { pool } from '../src/db/index.ts';
import { ensureSeedData, syncEnvSuperAdmin } from '../src/db/seed.ts';

dotenv.config();

async function main() {
  await ensureSeedData();
  const res = await syncEnvSuperAdmin();
  if (!res.configured) {
    console.error(
      'Chưa cấu hình ADMIN_EMAIL và ADMIN_PASSWORD (tối thiểu 8 ký tự) trong biến môi trường.',
    );
    process.exitCode = 1;
  } else {
    console.log(`Đã khởi tạo Super Admin bảo mật cho email: ${res.adminEmail}`);
  }
  await pool.end();
}

main().catch((err) => {
  console.error('Admin initialization failed:', err);
  process.exit(1);
});
