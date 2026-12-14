import { ArrowRight, BookOpen, Heart, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { motion, useReducedMotion, useScroll } from 'motion/react';
import { useEffect, useState } from 'react';
import { FadeIn, MOTION_EASE } from './MotionPrimitives.tsx';
import { SafeImage } from './SafeImage.tsx';

interface LandingPageProps {
  onOpenAuth: (initialTab?: 'login' | 'register') => void;
  onOpenAdminPortal: () => void;
}

export function LandingPage({ onOpenAuth, onOpenAdminPortal }: LandingPageProps) {
  const prefersReduced = useReducedMotion();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const unsub = scrollY.on('change', (latest) => {
      setScrolled(latest > 24);
    });
    return () => unsub();
  }, [scrollY]);

  const featureCards = [
    {
      id: undefined,
      icon: Heart,
      iconColor: 'text-rose-600',
      title: '01. Dating & Friendship linh hoạt',
      desc: 'Tự chọn mục tiêu tìm người yêu, kết bạn, tìm bạn học nhóm, bạn chung sở thích hay đồng hành sự kiện. Không giới hạn lượt Like mỗi ngày.',
      spanClass: '',
    },
    {
      id: 'smart-matching',
      icon: Sparkles,
      iconColor: 'text-blue-600',
      title: '02. Matching thông minh & Bắt chuyện tự nhiên',
      desc: 'Phân tích 8 nhóm tiêu chí có trọng số (tính cách, sở thích, mục tiêu, giá trị, giao tiếp, lối sống, trường ngành, khoảng cách) và gợi ý câu mở đầu tiếng Việt tự nhiên.',
      spanClass: '',
    },
    {
      id: 'safety',
      icon: ShieldCheck,
      iconColor: 'text-emerald-600',
      title: '03. Bảo vệ người dùng 16–17 tuổi',
      desc: 'Cách ly hoàn toàn hai nhóm 16–17 và 18+ trong khám phá, ghép đôi Dating và phòng chat. Tùy chỉnh quyền riêng tư được thực thi chặt chẽ ở máy chủ.',
      spanClass: '',
    },
    {
      id: 'community',
      icon: Users,
      iconColor: 'text-amber-600',
      title: '04. Phòng chat nhóm theo Trường & Sở thích',
      desc: 'Tham gia nhóm cùng trường đại học, ngành học hoặc câu lạc bộ sở thích với nhắn tin thời gian thực, gửi tệp, thu hồi tin nhắn và gọi thoại/video WebRTC.',
      spanClass: '',
    },
    {
      id: undefined,
      icon: BookOpen,
      iconColor: 'text-indigo-600',
      title: '05. Tôn trọng sự đa dạng & quyền kiểm soát dữ liệu',
      desc: 'Hỗ trợ đa dạng bản dạng giới và đối tượng kết nối. Bạn có toàn quyền ẩn trạng thái online, ẩn khoảng cách chính xác, bật chế độ ẩn danh, xuất dữ liệu cá nhân hoặc xóa tài khoản bất cứ lúc nào.',
      spanClass: 'md:col-span-2',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col overflow-x-hidden">
      {/* 3-Zone Top Bar Contract */}
      <header
        className={`sticky top-0 z-30 transition-all duration-200 border-b ${
          scrolled
            ? 'bg-white/95 backdrop-blur-md border-slate-200 shadow-sm'
            : 'bg-white/85 backdrop-blur-md border-slate-200/70'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            StudentConnect
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Tính năng
            </a>
            <a href="#smart-matching" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Gợi ý phù hợp
            </a>
            <a href="#safety" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              An toàn 16–17
            </a>
            <a href="#community" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Cộng đồng
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <motion.button
              whileHover={prefersReduced ? undefined : { y: -1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              type="button"
              onClick={() => onOpenAuth('register')}
              className="hidden sm:inline-flex min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              Đăng ký
            </motion.button>
            <motion.button
              whileHover={prefersReduced ? undefined : { y: -1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              type="button"
              onClick={() => onOpenAuth('login')}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              Đăng nhập
            </motion.button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-14 lg:pb-16">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <FadeIn delay={0.04} y={10}>
                <p className="text-sm font-semibold text-rose-600 mb-3">
                  Dành riêng cho học sinh 16+ &amp; sinh viên trên 34 Tỉnh/Thành Việt Nam
                </p>
              </FadeIn>
              <FadeIn delay={0.1} y={14}>
                <h1
                  className="font-display font-extrabold tracking-tight text-slate-900 leading-[1.08] mb-5"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
                >
                  Tìm người thương, kết bạn học nhóm và mở rộng thanh xuân.
                </h1>
              </FadeIn>
              <FadeIn delay={0.16} y={12}>
                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                  Kết hợp trải nghiệm kết nối chọn lọc của Tinder, Bumble và Hinge cùng thuật toán
                  phân tích độ tương thích 8 tiêu chí, danh mục trường học theo từng tỉnh/thành phố
                  và lớp bảo vệ riêng biệt cho nhóm tuổi 16–17.
                </p>
              </FadeIn>

              <FadeIn delay={0.22} y={10}>
                <div className="flex flex-wrap items-center gap-3 mb-4">
                  <motion.button
                    whileHover={prefersReduced ? undefined : { y: -2, scale: 1.01 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="min-h-[48px] px-6 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
                  >
                    <span>Tạo hồ sơ sinh viên</span>
                    <ArrowRight className="w-4 h-4" />
                  </motion.button>
                  <motion.button
                    whileHover={prefersReduced ? undefined : { y: -1 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="min-h-[48px] px-6 py-3 rounded-2xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Đăng nhập
                  </motion.button>
                </div>
              </FadeIn>
            </div>

            <div className="lg:col-span-6">
              <motion.div
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.97, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: prefersReduced ? 0 : 0.45, delay: 0.12, ease: MOTION_EASE }}
                className="h-full min-h-[320px] rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-sm"
              >
                <SafeImage
                  src="/src/assets/images/hero_campus_friends_1797222982885.jpg"
                  alt="Sinh viên Việt Nam trò chuyện và học nhóm tại khuôn viên đại học"
                  className="w-full h-full object-cover"
                />
              </motion.div>
            </div>
          </div>

          {/* 4-column Strip below Hero */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 pt-8 border-t border-slate-200">
            {[
              { kpi: '100%', desc: 'Match hai chiều mới mở nhắn tin riêng' },
              { kpi: '16–17 vs 18+', desc: 'Tách biệt nghiêm ngặt theo nhóm độ tuổi' },
              { kpi: '34 Tỉnh/Thành', desc: 'Danh mục trường học phân cấp theo địa phương' },
              { kpi: 'Verified', desc: 'Xác minh thẻ & giấy tờ sinh viên' },
            ].map((item, idx) => (
              <FadeIn key={item.kpi} delay={0.18 + idx * 0.05} y={10}>
                <p className="font-mono-tabular text-2xl font-bold text-slate-900">{item.kpi}</p>
                <p className="text-sm text-slate-600 mt-1">{item.desc}</p>
              </FadeIn>
            ))}
          </div>
        </section>

        {/* Capabilities Grid */}
        <section id="features" className="bg-white border-y border-slate-200 py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <motion.div
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: prefersReduced ? 0 : 0.3, ease: MOTION_EASE }}
              className="max-w-2xl mb-10"
            >
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Một không gian kết nối chất lượng, không phải mạng xã hội ồn ào
              </h2>
              <p className="text-slate-600 mt-2">
                Tập trung vào sự phù hợp thực chất từ tính cách, ngành học đến mục tiêu kết nối của bạn.
              </p>
            </motion.div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featureCards.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <motion.article
                    key={card.title}
                    id={card.id}
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{
                      duration: prefersReduced ? 0 : 0.28,
                      delay: prefersReduced ? 0 : idx * 0.05,
                      ease: MOTION_EASE,
                    }}
                    whileHover={prefersReduced ? undefined : { y: -3, transition: { duration: 0.16 } }}
                    className={`p-6 rounded-2xl border border-slate-200 bg-slate-50/60 transition-shadow hover:shadow-md ${card.spanClass}`}
                  >
                    <Icon className={`w-6 h-6 ${card.iconColor} mb-4`} />
                    <h3 className="font-display text-lg font-bold text-slate-900 mb-2">
                      {card.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{card.desc}</p>
                  </motion.article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <p className="font-medium text-slate-700">StudentConnect Việt Nam</p>
          <div className="flex flex-wrap items-center gap-4">
            <span>Nền tảng kết nối sinh viên an toàn · Tôn trọng quyền riêng tư</span>
            <button
              type="button"
              onClick={onOpenAdminPortal}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 underline underline-offset-4 cursor-pointer"
            >
              Cổng Quản trị
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
