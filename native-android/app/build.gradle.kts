import java.util.Properties

plugins {
    id("com.android.application")
    id("com.google.gms.google-services")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

android {
    namespace = "com.anonyoumss.gatver"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.anonyoumss.quaver"
        minSdk = 26
        targetSdk = 36
        versionCode = 6
        versionName = "2.0.2"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

// Candidate alignment: must be verified with dependencyInsight and build.
configurations.configureEach {
    resolutionStrategy.force(
        "com.google.firebase:firebase-analytics:22.1.2",
        "com.google.android.gms:play-services-measurement:22.1.2",
        "com.google.android.gms:play-services-measurement-api:22.1.2",
        "com.google.android.gms:play-services-measurement-base:22.1.2",
        "com.google.android.gms:play-services-measurement-impl:22.1.2",
        "com.google.android.gms:play-services-measurement-sdk:22.1.2",
        "com.google.android.gms:play-services-measurement-sdk-api:22.1.2"
    )
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    // Offline LaTeX rendering for quant questions
    implementation("ru.noties:jlatexmath-android:0.2.0")

    // Firebase (BoM manages versions)
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-analytics")
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-firestore")

    testImplementation("junit:junit:4.13.2")
}
