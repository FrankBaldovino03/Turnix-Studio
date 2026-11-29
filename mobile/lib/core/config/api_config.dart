class ApiConfig {
  /// URL de producción en Railway (puede sobreescribirse con --dart-define=API_URL=...)
  static const String baseUrl = String.fromEnvironment(
    'API_URL',
    defaultValue: 'https://turnix-studio-production.up.railway.app',
  );

  static Uri uri(String path, [Map<String, dynamic>? query]) {
    final normalized = path.startsWith('/') ? path : '/$path';
    final parsed = Uri.parse('$baseUrl$normalized');
    if (query == null || query.isEmpty) return parsed;
    return parsed.replace(
      queryParameters: query.map((k, v) => MapEntry(k, v?.toString() ?? '')),
    );
  }
}
