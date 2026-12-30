package com.silsilalabs.qadr

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Saves a crash of the Android app itself to the phone, so the app can send it
 * as a crash report the next time it opens (src/crashSetup.ts). Only the error
 * type, its message and code locations are kept; the app cleans the message
 * again before sending (src/crashReport.ts). At most five are kept.
 */
object CrashRecorder {
    private const val DIR = "crash-reports"
    private const val MAX_FILES = 5
    private const val MAX_FRAMES = 12

    @Volatile private var installed = false

    fun install(context: Context) {
        if (installed) return
        installed = true
        val app = context.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try {
                save(app, error)
            } catch (_: Throwable) {
                // Never get in the way of the crash itself.
            }
            previous?.uncaughtException(thread, error)
        }
    }

    /** The report as JSON, in the shape src/crashReport.ts reads. */
    fun reportJson(error: Throwable, version: String): JSONObject {
        val frames = StringBuilder()
        var count = 0
        var next: Throwable? = error
        var depth = 0
        while (next != null && depth < 4 && count < MAX_FRAMES) {
            val current: Throwable = next
            if (depth > 0) frames.append("Caused by: ").append(current.javaClass.name).append('\n')
            for (frame in current.stackTrace) {
                if (count >= MAX_FRAMES) break
                frames.append("at ").append(frame.className).append('.').append(frame.methodName)
                    .append('(').append(frame.fileName ?: "Unknown Source")
                if (frame.lineNumber >= 0) frames.append(':').append(frame.lineNumber)
                frames.append(")\n")
                count++
            }
            next = current.cause?.takeIf { it !== current }
            depth++
        }
        return JSONObject()
            .put("platform", "android")
            .put("kind", "native")
            .put("name", error.javaClass.name)
            .put("message", (error.message ?: "").take(300))
            .put("stack", frames.toString())
            .put("where", "")
            .put("version", version)
    }

    private fun save(context: Context, error: Throwable) {
        val dir = File(context.filesDir, DIR).apply { mkdirs() }
        val existing = dir.listFiles()?.sortedBy { it.name } ?: emptyList()
        if (existing.size >= MAX_FILES) existing.take(existing.size - MAX_FILES + 1).forEach { it.delete() }
        File(dir, "${System.currentTimeMillis()}.json")
            .writeText(reportJson(error, BuildConfig.VERSION_NAME).toString())
    }

    /** Saved crashes, oldest first. Each file is deleted once read. */
    fun take(context: Context): List<String> {
        val dir = File(context.filesDir, DIR)
        val files = dir.listFiles()?.sortedBy { it.name } ?: return emptyList()
        return files.mapNotNull { file ->
            try {
                file.readText().also { file.delete() }
            } catch (_: Throwable) {
                file.delete()
                null
            }
        }
    }
}
