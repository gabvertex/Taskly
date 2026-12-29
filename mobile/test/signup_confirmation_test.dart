import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show AuthException;
import 'package:taskly/providers/auth_provider.dart';
import 'package:taskly/providers/language_provider.dart';
import 'package:taskly/providers/theme_provider.dart';
import 'package:taskly/screens/login_screen.dart';
import 'package:taskly/screens/register_screen.dart';

class _PendingAuth extends AuthProvider {
  @override
  Future<bool> register(String name, String email, String password) async => true;

  @override
  Future<void> login(String email, String password) async {
    throw const AuthException('Email not confirmed', code: 'email_not_confirmed');
  }
}

void main() {
  testWidgets('Unconfirmed signup returns to login with a verification prompt', (
    tester,
  ) async {
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AuthProvider>(create: (_) => _PendingAuth()),
          ChangeNotifierProvider(create: (_) => LanguageProvider()),
          ChangeNotifierProvider(create: (_) => ThemeProvider()),
        ],
        child: const MaterialApp(home: LoginScreen()),
      ),
    );
    await tester.tap(find.byType(TextButton));
    await tester.pumpAndSettle();
    expect(find.byType(RegisterScreen), findsOneWidget);
    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), 'Example');
    await tester.enterText(fields.at(1), 'qa@example.invalid');
    await tester.enterText(fields.at(2), 'test-only');
    await tester.tap(find.byType(ElevatedButton));
    await tester.pumpAndSettle();
    expect(find.text('Controlla la posta'), findsOneWidget);
    expect(tester.widget<TextField>(fields.at(2)).controller!.text, isEmpty);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
    expect(find.byType(LoginScreen), findsOneWidget);
    await tester.enterText(fields.at(0), 'qa@example.invalid');
    await tester.enterText(fields.at(1), 'test-only');
    await tester.tap(find.byType(ElevatedButton));
    await tester.pumpAndSettle();
    expect(find.text('Controlla la posta'), findsOneWidget);
    expect(find.byType(LoginScreen), findsOneWidget);
  });
}
