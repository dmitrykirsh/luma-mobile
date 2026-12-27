pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
        maven("https://jitpack.io") {
            content {
                includeModule("com.github.MuntashirAkon", "libadb-android")
                includeModule("com.github.MuntashirAkon.spake2-java", "spake2-android")
            }
        }
    }
}
rootProject.name = "LumaMobile"
include(":app")
