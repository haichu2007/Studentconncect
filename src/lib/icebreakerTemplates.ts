export interface IcebreakerContext {
  viewerName: string;
  candidateName: string;
  viewerUniversity: string;
  candidateUniversity: string;
  viewerMajor: string;
  candidateMajor: string;
  viewerCity: string;
  candidateCity: string;
  viewerGoal: string;
  candidateGoal: string;
  sharedInterestSlugs: string[];
  sharedInterestLabels: string[];
  candidateInterests: string[];
  candidatePrompts?: Array<{ question: string; answer: string }>;
}

/**
 * Thư viện mẫu câu gợi ý bắt chuyện tiếng Việt có thể mở rộng.
 * Mỗi slug sở thích ánh xạ tới danh sách mẫu câu tự nhiên cho sinh viên Việt Nam.
 */
export const INTEREST_ICEBREAKER_TEMPLATES: Record<string, string[]> = {
  photography: [
    'Hai bạn đều thích nhiếp ảnh. Lần gần nhất bạn chụp ảnh ở đâu?',
    'Cùng mê chụp ảnh nè! Bạn thích chụp ảnh film, chân dung hay phong cảnh đường phố hơn?',
  ],
  football: [
    'Hai bạn đều thích bóng đá. Bạn thường theo dõi đội bóng nào?',
    'Cùng đam mê bóng đá! Cuối tuần bạn có hay ra sân đá giao lưu cùng bạn bè không?',
  ],
  coffee: [
    'Hai bạn đều thích cà phê & trò chuyện. Quán cà phê quen để học bài hoặc chill của bạn ở đâu thế?',
    'Team mê cà phê gặp nhau rồi! Bạn thuộc hội cà phê sữa đá truyền thống hay cold brew?',
  ],
  coding: [
    'Hai bạn đều quan tâm lập trình & công nghệ. Dạo này bạn đang làm project hay tìm hiểu mảng nào thú vị?',
    'Cùng dân công nghệ nè! Bạn thích làm việc nhóm ở quán cà phê hay thư viện trường hơn?',
  ],
  'study-group': [
    'Hai bạn đều thích học nhóm. Bạn thường ôn bài hiệu quả nhất vào khung giờ nào trong ngày?',
    'Cùng tìm bạn học tiến bộ! Học kỳ này bạn đang tập trung môn học hay chứng chỉ nào nhất?',
  ],
  guitar: [
    'Hai bạn đều yêu thích guitar & acoustic. Dạo này bạn hay tập hoặc nghe bản nhạc nào nhất?',
    'Cùng gu acoustic nè! Nếu có buổi giao lưu đàn hát cuối tuần ở công viên, bạn muốn chọn bài gì đầu tiên?',
  ],
  'indie-music': [
    'Hai bạn đều nghe nhạc Indie Việt. Nghệ sĩ hay playlist nào bạn đang nghe lặp lại nhiều nhất tuần này?',
    'Cùng gu Indie! Bạn từng đi show acoustic hoặc lễ hội âm nhạc sinh viên nào ấn tượng nhất chưa?',
  ],
  design: [
    'Hai bạn đều thích UI/UX & thiết kế. Bạn đang lấy cảm hứng sáng tạo từ phong cách hay nguồn nào dạo gần đây?',
    'Cùng quan tâm thiết kế! Bạn thích làm đồ án sáng tạo một mình hay brainstorm cùng team hơn?',
  ],
  badminton: [
    'Hai bạn đều thích chơi cầu lông. Bạn thường đánh ở sân khu vực nào và trình độ tầm nào rồi?',
    'Có kèo cầu lông chung sở thích nè! Cuối tuần bạn hay chơi đơn hay đánh đôi cho vui?',
  ],
  running: [
    'Hai bạn đều thích chạy bộ. Bạn thường chạy cung đường công viên nào và hay chạy sáng sớm hay chiều tối?',
    'Cùng hội chạy bộ! Mục tiêu cự ly sắp tới của bạn là 5km, 10km hay tham gia giải chạy sinh viên?',
  ],
  boardgame: [
    'Hai bạn đều thích boardgame. Tựa game tủ của bạn mỗi lần tụ tập bạn bè là gì — Ma Sói, Catan hay Uno?',
    'Gặp đúng cạ boardgame rồi! Bạn thích game chiến thuật cân não hay game giải trí vui nhộn?',
  ],
  english: [
    'Hai bạn đều thích luyện nói tiếng Anh. Bạn thường luyện speaking qua podcast, phim ảnh hay câu lạc bộ?',
    'Cùng mục tiêu nâng trình tiếng Anh! Bạn có muốn thử trao đổi vài câu bằng tiếng Anh về chủ đề bạn thích không?',
  ],
  startup: [
    'Hai bạn đều quan tâm khởi nghiệp sinh viên. Ý tưởng hoặc lĩnh vực nào đang khiến bạn tò mò nhất hiện nay?',
    'Cùng tinh thần startup! Bạn đã từng tham gia cuộc thi ý tưởng hay dự án CLB nào ở trường chưa?',
  ],
  travel: [
    'Hai bạn đều thích du lịch & khám phá. Điểm đến tiếp theo trong danh sách muốn đi của bạn là ở đâu?',
    'Cùng mê xê dịch! Chuyến đi cùng bạn bè đáng nhớ nhất thời sinh viên của bạn là ở đâu thế?',
  ],
  books: [
    'Hai bạn đều thích đọc sách & podcast. Cuốn sách hoặc tập podcast gần nhất khiến bạn tâm đắc là gì?',
    'Cùng gu đọc sách! Bạn thích sách kỹ năng, văn học hay tâm lý học hơn?',
  ],
  volunteering: [
    'Hai bạn đều thích hoạt động tình nguyện & cộng đồng. Chiến dịch tình nguyện nào để lại cho bạn nhiều kỷ niệm nhất?',
    'Cùng năng lượng tích cực vì cộng đồng! Kỳ tới bạn có dự định tham gia CLB hay hoạt động xã hội nào không?',
  ],
  matcha: [
    'Hai bạn đều mê khám phá quán matcha! Quán nào ở thành phố khiến bạn ấn tượng nhất đến giờ?',
    'Hội yêu matcha điểm danh! Bạn thích vị matcha latte dịu nhẹ hay đậm vị nguyên bản hơn?',
  ],
};

/**
 * Quy tắc nhận diện theo từ khóa tiếng Việt khi sở thích được mở rộng thêm.
 */
export const KEYWORD_ICEBREAKER_RULES: Array<{ keywords: string[]; template: string }> = [
  {
    keywords: ['nhiếp ảnh', 'chụp ảnh', 'photo', 'film'],
    template: 'Hai bạn đều thích nhiếp ảnh. Lần gần nhất bạn chụp ảnh ở đâu?',
  },
  {
    keywords: ['bóng đá', 'football', 'soccer', 'đá banh'],
    template: 'Hai bạn đều thích bóng đá. Bạn thường theo dõi đội bóng nào?',
  },
  {
    keywords: ['cà phê', 'coffee', 'cafe'],
    template: 'Hai bạn đều thích đi cà phê. Quán ruột để học bài hay trò chuyện của bạn ở đâu?',
  },
  {
    keywords: ['sách', 'book', 'podcast'],
    template: 'Hai bạn đều thích đọc sách và nghe podcast. Gần đây bạn đang theo dõi đầu sách nào hay?',
  },
  {
    keywords: ['nhạc', 'music', 'guitar', 'indie', 'acoustic'],
    template: 'Hai bạn có chung gu âm nhạc. Bài hát nào đang nằm đầu playlist của bạn tuần này?',
  },
];

export const GOAL_ICEBREAKER_TEMPLATES: Record<string, string[]> = {
  study_buddy: [
    'Mình thấy bạn cũng đang tìm bạn học cùng tiến. Dạo này bạn hay ôn bài ở thư viện hay quán cà phê yên tĩnh?',
    'Rất vui được kết nối học tập! Kỳ này bạn đang muốn cải thiện môn học hay kỹ năng nào nhất?',
  ],
  dating: [
    'Chào bạn! Mình ấn tượng với phần giới thiệu của bạn — một buổi hẹn cà phê cuối tuần lý tưởng với bạn sẽ như thế nào?',
    'Rất vui được làm quen! Nếu có dịp gặp nhau lần đầu, bạn thích đi dạo triển lãm, nghe nhạc hay ngồi quán yên tĩnh?',
  ],
  friendship: [
    'Chào bạn! Rất vui được kết bạn mới trên StudentConnect — tuần này ở trường bạn có hoạt động gì thú vị không?',
    'Rất vui được làm quen cùng bạn! Ngoài giờ học trên lớp, bạn thường dành thời gian rảnh cho hoạt động nào?',
  ],
  hobby_partner: [
    'Thấy bạn cũng muốn tìm đồng đội chung sở thích! Cuối tuần này bạn có dự định tham gia hoạt động nào chưa?',
    'Chào bạn! Có vẻ tụi mình có cùng tần số sở thích — bình thường bạn hay sinh hoạt CLB hay tự trải nghiệm?',
  ],
  event_companion: [
    'Chào bạn! Sắp tới có workshop hay sự kiện sinh viên nào bạn đang muốn rủ người đi cùng không?',
    'Rất vui được kết nối! Bạn thường thích đi các buổi workshop sáng tạo, đêm nhạc hay hoạt động ngoài trời hơn?',
  ],
};

function normalizeText(val: string): string {
  return val.trim().toLowerCase();
}

export function generateIcebreakers(ctx: IcebreakerContext, maxItems = 3): string[] {
  const suggestions: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (text: string) => {
    const clean = text.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    suggestions.push(clean);
  };

  // 1. Mẫu câu theo sở thích chung theo slug
  for (const slug of ctx.sharedInterestSlugs) {
    const templates = INTEREST_ICEBREAKER_TEMPLATES[slug];
    if (templates && templates.length > 0) {
      pushUnique(templates[0]);
    }
    if (suggestions.length >= maxItems) return suggestions.slice(0, maxItems);
  }

  // 2. Mẫu câu theo từ khóa sở thích chung (hỗ trợ mở rộng linh hoạt)
  for (const label of ctx.sharedInterestLabels) {
    const lower = normalizeText(label);
    const matchedRule = KEYWORD_ICEBREAKER_RULES.find((rule) =>
      rule.keywords.some((kw) => lower.includes(kw)),
    );
    if (matchedRule) {
      pushUnique(matchedRule.template);
    } else {
      pushUnique(`Hai bạn đều thích ${label.toLowerCase()}. Bạn bắt đầu với sở thích này từ khi nào thế?`);
    }
    if (suggestions.length >= maxItems) return suggestions.slice(0, maxItems);
  }

  // 3. Mẫu câu cùng trường / cùng ngành
  if (
    ctx.viewerUniversity &&
    ctx.candidateUniversity &&
    normalizeText(ctx.viewerUniversity) === normalizeText(ctx.candidateUniversity)
  ) {
    pushUnique(
      `Hai bạn cùng trường (${ctx.candidateUniversity}). Bạn đang học ngành gì và thường ngồi học ở khu nào?`,
    );
  }

  if (
    ctx.viewerMajor &&
    ctx.candidateMajor &&
    normalizeText(ctx.viewerMajor) === normalizeText(ctx.candidateMajor)
  ) {
    pushUnique(
      `Hai bạn cùng theo học ngành ${ctx.candidateMajor}. Môn học hoặc dự án nào làm bạn thấy hứng thú nhất kỳ này?`,
    );
  }

  if (suggestions.length >= maxItems) return suggestions.slice(0, maxItems);

  // 4. Mẫu câu theo câu hỏi mở trên hồ sơ ứng viên
  if (ctx.candidatePrompts && ctx.candidatePrompts.length > 0) {
    const firstPrompt = ctx.candidatePrompts[0];
    if (firstPrompt?.question && firstPrompt?.answer) {
      pushUnique(
        `Mình rất thích chia sẻ của bạn về "${firstPrompt.question}". Điều gì khiến bạn gắn bó với thói quen này vậy?`,
      );
    }
  }

  // 5. Mẫu câu theo mục tiêu kết nối
  const goalList =
    GOAL_ICEBREAKER_TEMPLATES[ctx.candidateGoal] ??
    GOAL_ICEBREAKER_TEMPLATES[ctx.viewerGoal] ??
    GOAL_ICEBREAKER_TEMPLATES.friendship;
  for (const line of goalList) {
    pushUnique(line);
    if (suggestions.length >= maxItems) break;
  }

  // 6. Fallback theo thành phố hoặc sở thích riêng của ứng viên
  if (suggestions.length < maxItems && ctx.candidateInterests.length > 0) {
    pushUnique(
      `Mình thấy bạn có sở thích ${ctx.candidateInterests[0].toLowerCase()}. Gần đây bạn có trải nghiệm gì mới với hoạt động này không?`,
    );
  }

  if (
    suggestions.length < maxItems &&
    ctx.viewerCity &&
    ctx.candidateCity &&
    normalizeText(ctx.viewerCity) === normalizeText(ctx.candidateCity)
  ) {
    pushUnique(
      `Cùng đang học tập ở ${ctx.candidateCity} nè! Cuối tuần bạn thường thích ghé khu vực nào để thư giãn?`,
    );
  }

  return suggestions.slice(0, maxItems);
}
