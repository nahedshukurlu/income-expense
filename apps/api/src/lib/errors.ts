import type { ErrorCode } from '@expense/shared';

/** An error with an HTTP status and a user-facing Azerbaijani message. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const Errors = {
  validation: (fields?: Record<string, string>) =>
    new AppError(400, 'VALIDATION_ERROR', 'Daxil edilən məlumatlar düzgün deyil.', fields),
  unauthorized: () => new AppError(401, 'UNAUTHORIZED', 'Davam etmək üçün daxil olun.'),
  tokenExpired: () => new AppError(401, 'TOKEN_EXPIRED', 'Sessiyanın vaxtı bitib, yenilənir.'),
  invalidPassword: () =>
    new AppError(400, 'INVALID_PASSWORD', 'Şifrə yanlışdır. Yenidən yoxlayın.'),
  invalidCredentials: () =>
    new AppError(401, 'INVALID_CREDENTIALS', 'E-poçt və ya şifrə yanlışdır.'),
  resetLinkInvalid: () =>
    new AppError(
      400,
      'RESET_LINK_INVALID',
      'Link etibarsızdır, istifadə olunub və ya vaxtı bitib. Yeni link istəyin.',
    ),
  emailUnavailable: () =>
    new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'Hazırda məktub göndərmək mümkün deyil. Bir az sonra yenidən cəhd edin.',
    ),
  emailTaken: () => new AppError(409, 'EMAIL_TAKEN', 'Bu e-poçt ilə artıq hesab yaradılıb.'),
  sessionExpired: () =>
    new AppError(
      401,
      'SESSION_EXPIRED',
      'Sessiyanın müddəti bitib. Zəhmət olmasa, yenidən daxil olun.',
    ),
  refreshInvalid: () =>
    new AppError(
      401,
      'REFRESH_INVALID',
      'Sessiya etibarsızdır. Zəhmət olmasa, yenidən daxil olun.',
    ),
  refreshReused: () =>
    new AppError(
      401,
      'REFRESH_REUSED',
      'Təhlükəsizlik məqsədilə bütün sessiyalar bağlandı. Zəhmət olmasa, yenidən daxil olun.',
    ),
  transactionNotFound: () => new AppError(404, 'NOT_FOUND', 'Əməliyyat tapılmadı.'),
  userNotFound: () => new AppError(404, 'NOT_FOUND', 'İstifadəçi tapılmadı.'),
  categoryNotFound: () => new AppError(404, 'NOT_FOUND', 'Kateqoriya tapılmadı.'),
  routeNotFound: () => new AppError(404, 'NOT_FOUND', 'Səhifə tapılmadı.'),
  categoryNameTaken: () =>
    new AppError(409, 'CATEGORY_NAME_TAKEN', 'Bu adda kateqoriya artıq var.'),
  categoryLimit: (max: number) =>
    new AppError(409, 'CATEGORY_LIMIT_REACHED', `Ən çox ${max} kateqoriya yarada bilərsiniz.`),
  categoryArchived: () =>
    new AppError(400, 'CATEGORY_ARCHIVED', 'Bu kateqoriya arxivdədir. Başqa kateqoriya seçin.'),
  categoryTypeMismatch: () =>
    new AppError(
      400,
      'CATEGORY_TYPE_MISMATCH',
      'Kateqoriyanın növü uyğun deyil: gündəlik xərclər üçün xərc, gəlir üçün gəlir kateqoriyası seçin.',
    ),
  monthlyItemNotFound: () => new AppError(404, 'NOT_FOUND', 'Aylıq element tapılmadı.'),
  monthOutOfRange: () =>
    new AppError(
      400,
      'MONTH_OUT_OF_RANGE',
      'Bu ay elementin dövrünə daxil deyil (başlanğıc və bitmə ayı arasında olmalıdır).',
    ),
  stopBeforeStart: () =>
    new AppError(
      400,
      'STOP_BEFORE_START',
      'Element bu aydan əvvəl başlamayıb, ona görə dayandırmaq olmaz. Onu tamamilə silin.',
    ),
  endBeforeStart: () =>
    new AppError(400, 'VALIDATION_ERROR', 'Bitmə ayı başlanğıc ayından əvvəl ola bilməz.', {
      endMonth: 'Bitmə ayı başlanğıc ayından əvvəl ola bilməz',
    }),
  monthlyItemLimit: (max: number) =>
    new AppError(
      409,
      'MONTHLY_ITEM_LIMIT_REACHED',
      `Ən çox ${max} aylıq gəlir və sabit xərc yarada bilərsiniz.`,
    ),
  invalidCursor: () => new AppError(400, 'INVALID_CURSOR', 'Səhifələmə parametri yanlışdır.'),
  rateLimited: () =>
    new AppError(429, 'RATE_LIMITED', 'Çox sayda cəhd edildi. Bir az sonra yenidən yoxlayın.'),
  futureDate: () => new AppError(400, 'FUTURE_DATE', 'Gələcək tarix seçmək olmaz.'),
  databaseUnavailable: () =>
    new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'Verilənlər bazasına qoşulmaq mümkün olmadı. Bir az sonra yenidən cəhd edin.',
    ),
  internal: () =>
    new AppError(
      500,
      'INTERNAL_ERROR',
      'Gözlənilməz xəta baş verdi. Bir az sonra yenidən cəhd edin.',
    ),
};
