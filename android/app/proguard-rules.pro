# Regras R8 / ProGuard para Impacto Edu (Capacitor + OneSignal + Plugins Nativos)

# Manter metadados mínimos para stack traces legíveis no Play Console sem expor nomes de arquivos
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Preservar classes Android Entry Points declaradas no AndroidManifest.xml
-keep public class br.com.impactoedu.agenda.EduApp { *; }
-keep public class br.com.impactoedu.agenda.MainActivity { *; }
-keep public class br.com.impactoedu.agenda.CrashActivity { *; }

# Preservar invocação via Reflection em EduApp.initOneSignalSafely()
-keepclassmembers class com.onesignal.OneSignal {
    public static void initWithContext(android.content.Context, java.lang.String);
}

# Preservar plugins Capacitor locais e de terceiros registrados via reflexão/anotação
-keep @com.getcapacitor.annotation.CapacitorPlugin class * {
    <init>(...);
    @com.getcapacitor.PluginMethod <methods>;
}
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
}

# Preservar interfaces JavaScript expostas ao WebView pelo Capacitor Bridge
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
