package com.silsilalabs.qadr

import android.app.Application

/** Starts before any screen, SMS receiver or background job, so their crashes are saved too. */
class QadrApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        CrashRecorder.install(this)
    }
}
