import { initAnalytics } from '@/lib/analytics';
import { captureResetToken } from '@/lib/reset-token';

// First, so that analytics never sees a URL with a password reset token.
captureResetToken();
initAnalytics();
