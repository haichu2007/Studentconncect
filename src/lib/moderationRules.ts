export interface ModerationRiskAssessment {
  riskScore: number;
  assessment: string;
  recommendedAction: 'review_urgently' | 'warn_or_review' | 'review_manually';
}

/**
 * Đánh giá mức độ rủi ro tham khảo bằng quy tắc nội bộ (không dùng API AI bên ngoài).
 * Chỉ hỗ trợ quản trị viên ưu tiên xử lý — tuyệt đối không tự động khóa tài khoản.
 */
export function assessModerationRiskByRules(params: {
  reason: string;
  details: string;
}): ModerationRiskAssessment {
  const combined = `${params.reason} ${params.details}`.toLowerCase();

  const highRiskKeywords = [
    '16',
    '17',
    'dưới tuổi',
    'sai độ tuổi',
    'trẻ vị thành niên',
    'đe dọa',
    'tống tiền',
    'lừa đảo',
    'chuyển khoản',
    'nhạy cảm',
    'quấy rối',
  ];

  const mediumRiskKeywords = ['giả mạo', 'spam', 'quảng cáo', 'link', 'xúc phạm', 'ngôn từ'];

  let score = 35;
  if (highRiskKeywords.some((k) => combined.includes(k))) {
    score = 82;
  } else if (mediumRiskKeywords.some((k) => combined.includes(k))) {
    score = 55;
  }

  if (params.details.trim().length > 60) {
    score = Math.min(95, score + 8);
  }

  if (score >= 75) {
    return {
      riskScore: score,
      assessment:
        'Mức độ ưu tiên cao theo quy tắc an toàn (có dấu hiệu vi phạm độ tuổi, quấy rối hoặc lừa đảo). Quản trị viên cần kiểm tra ngay.',
      recommendedAction: 'review_urgently',
    };
  }

  if (score >= 50) {
    return {
      riskScore: score,
      assessment:
        'Mức độ rủi ro trung bình: có dấu hiệu spam hoặc thông tin chưa xác thực, đề xuất quản trị viên rà soát ngữ cảnh.',
      recommendedAction: 'warn_or_review',
    };
  }

  return {
    riskScore: score,
    assessment: 'Mức độ rủi ro thấp: đang chờ quản trị viên kiểm tra thủ công theo quy trình.',
    recommendedAction: 'review_manually',
  };
}
