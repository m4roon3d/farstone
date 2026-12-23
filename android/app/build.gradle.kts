plugins { id("com.android.application") }

android {
    namespace = "app.farstone"
    compileSdk = 36
    defaultConfig {
        applicationId = "app.farstone"
        minSdk = 26
        targetSdk = 36
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0.$versionCode"
    }
    signingConfigs {
        create("release") {
            // the key and its passwords come from the repository's secrets; see README
            System.getenv("ANDROID_KEYSTORE")?.let { storeFile = file(it) }
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
    buildTypes {
        release { isMinifyEnabled = false; if (System.getenv("ANDROID_KEYSTORE") != null) signingConfig = signingConfigs.getByName("release"); ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") } }
        debug { applicationIdSuffix = ".debug"; ndk { abiFilters += listOf("x86_64", "arm64-v8a") } }
    }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_21; targetCompatibility = JavaVersion.VERSION_21 }
    // the site, map engine and fonts, put here by bundle.py
    androidResources { noCompress += listOf("woff2", "pbf") }
    packaging { jniLibs { useLegacyPackaging = true } }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.activity:activity-ktx:1.13.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("io.github.rallista:valhalla-mobile:0.6.4")
}
