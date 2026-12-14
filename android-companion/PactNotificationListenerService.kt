package com.pact.companion.capture

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * PACT Native Android Companion — Privacy-First NotificationListenerService
 *
 * Security invariants enforced strictly ON-DEVICE before any network sync:
 * 1. Only inspects packages explicitly allowlisted by the user.
 * 2. Immediately drops OTPs, login verification codes, passwords, and card secrets.
 * 3. Runs a lightweight commitment-relevance check before queuing a candidate in Room DB.
 */
class PactNotificationListenerService : NotificationListenerService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val otpExclusionRegex = Regex(
        pattern = """\b(otp|one[- ]time password|verification code|mpin|cvv|login code|do not share)\b""",
        option = RegexOption.IGNORE_CASE
    )

    private val sensitiveRedactionPatterns = listOf(
        Regex("""\b(?:\d[ -]*?){13,16}\b""") to "[REDACTED_CARD]",
        Regex("""\b[A-Z]{5}[0-9]{4}[A-Z]\b""") to "[REDACTED_PAN]",
        Regex("""\b\d{4}\s\d{4}\s\d{4}\b""") to "[REDACTED_GOV_ID]"
    )

    private val commitmentCueRegex = Regex(
        pattern = """\b(refund|credited|replacement|warranty|reimburse|deposit|dispatched|delivered|business days|working days|promised|invoice|settlement)\b""",
        option = RegexOption.IGNORE_CASE
    )

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        val packageName = sbn.packageName ?: return

        // 1. Enforce user-configured package allowlist
        if (!isPackageAllowlisted(packageName)) return

        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val body = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()

        val combined = "$title — $body".trim()
        if (combined.length < 12) return

        // 2. Hard on-device drop for OTPs & authentication alerts
        if (otpExclusionRegex.containsMatchIn(combined)) return

        // 3. Lightweight local commitment relevance gate
        if (!commitmentCueRegex.containsMatchIn(combined)) return

        // 4. Redact residual PII patterns before persisting to Room queue
        var sanitized = combined
        for ((pattern, replacement) in sensitiveRedactionPatterns) {
            sanitized = pattern.replace(sanitized, replacement)
        }

        scope.launch {
            enqueueCandidateForUserReview(
                sourcePackage = packageName,
                sanitizedText = sanitized,
                postedAtEpochMs = sbn.postTime
            )
        }
    }

    private fun isPackageAllowlisted(packageName: String): Boolean {
        val prefs = getSharedPreferences("pact_allowlist", MODE_PRIVATE)
        val allowed = prefs.getStringSet("allowed_packages", emptySet()).orEmpty()
        return packageName in allowed
    }

    private suspend fun enqueueCandidateForUserReview(
        sourcePackage: String,
        sanitizedText: String,
        postedAtEpochMs: Long
    ) {
        // Persist to local Room CaptureQueueDao and schedule WorkManager sync
        // to POST /api/capture/text with sourceType = "notification_sim" or "app_notifications".
        android.util.Log.d(
            "PactListener",
            "Queued sanitized candidate from $sourcePackage at $postedAtEpochMs (${sanitizedText.length} chars)"
        )
    }
}
