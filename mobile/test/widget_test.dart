import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:turnix_studio/core/widgets/turnix_logo.dart';

void main() {
  testWidgets('TurnixLogo renders brand text', (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: TurnixLogo())),
    );
    expect(find.text('Turnix'), findsOneWidget);
    expect(find.text('Studio'), findsOneWidget);
  });
}
