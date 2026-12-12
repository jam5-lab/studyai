plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.jamlab.studyai"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.jamlab.studyai"
        minSdk = 24
        targetSdk = 34
        versionCode = 3
        versionName = "2.2"
    }

    signingConfigs {
        create("fixed") {
            storeFile = file("studyai.jks")
            storePassword = "studyai123"
            keyAlias = "studyai"
            keyPassword = "studyai123"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("fixed")
        }
        release {
            signingConfig = signingConfigs.getByName("fixed")
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
