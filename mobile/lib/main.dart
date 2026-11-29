import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'core/theme/app_theme.dart';
import 'core/widgets/turnix_logo.dart';
import 'features/admin/admin_shell.dart';
import 'features/auth/login_screen.dart';
import 'features/worker/worker_shell.dart';
import 'state/app_state.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    ChangeNotifierProvider(
      create: (_) => AppState()..init(),
      child: const TurnixMobileApp(),
    ),
  );
}

class TurnixMobileApp extends StatelessWidget {
  const TurnixMobileApp({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();

    return MaterialApp(
      title: 'Turnix Studio',
      debugShowCheckedModeBanner: false,
      theme: TurnixTheme.build(app.palette, false),
      darkTheme: TurnixTheme.build(app.palette, true),
      themeMode: app.isDark ? ThemeMode.dark : ThemeMode.light,
      home: !app.initialized
          ? const Scaffold(
              backgroundColor: TurnixTheme.petrol,
              body: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TurnixLogo(
                      iconSize: 44,
                      titleSize: 30,
                      subtitleSize: 19,
                      iconColor: Color(0xFF38BDF8),
                      titleColor: Colors.white,
                      subtitleColor: Color(0xFF7DD3FC),
                    ),
                    SizedBox(height: 22),
                    CircularProgressIndicator(color: Color(0xFF38BDF8)),
                  ],
                ),
              ),
            )
          : !app.isLoggedIn
              ? const LoginScreen()
              : (app.role == 'trabajador'
                  ? const WorkerShell()
                  : const AdminShell()),
    );
  }
}
