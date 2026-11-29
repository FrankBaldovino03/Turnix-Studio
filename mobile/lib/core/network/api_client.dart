import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/api_config.dart';
import '../storage/secure_storage.dart';

class ApiResponse {
  final int statusCode;
  final bool ok;
  final Map<String, dynamic> data;
  final String? error;

  const ApiResponse({
    required this.statusCode,
    required this.ok,
    required this.data,
    this.error,
  });
}

class ApiClient {
  static Future<Map<String, String>> _headers({bool withAuth = true}) async {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Turnix-Client': 'mobile',
    };
    if (withAuth) {
      final token = await SecureStorageService.getToken();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }
    return headers;
  }

  static Future<ApiResponse> get(
    String path, {
    Map<String, dynamic>? query,
    bool withAuth = true,
  }) async {
    try {
      final res = await http
          .get(ApiConfig.uri(path, query), headers: await _headers(withAuth: withAuth))
          .timeout(const Duration(seconds: 20));
      return _parse(res);
    } catch (e) {
      return ApiResponse(
        statusCode: 0,
        ok: false,
        data: const {},
        error: 'Sin conexión con el servidor. Verifica tu internet.',
      );
    }
  }

  static Future<ApiResponse> post(
    String path, {
    Map<String, dynamic>? body,
    bool withAuth = true,
  }) async {
    try {
      final res = await http
          .post(
            ApiConfig.uri(path),
            headers: await _headers(withAuth: withAuth),
            body: jsonEncode(body ?? const {}),
          )
          .timeout(const Duration(seconds: 25));
      return _parse(res);
    } catch (e) {
      return ApiResponse(
        statusCode: 0,
        ok: false,
        data: const {},
        error: 'Sin conexión con el servidor. Verifica tu internet.',
      );
    }
  }

  static ApiResponse _parse(http.Response res) {
    Map<String, dynamic> decoded = {};
    try {
      final raw = jsonDecode(utf8.decode(res.bodyBytes));
      if (raw is Map<String, dynamic>) {
        decoded = raw;
      }
    } catch (_) {}

    final isOk = res.statusCode >= 200 &&
        res.statusCode < 300 &&
        (decoded['ok'] != false);
    final err = decoded['error']?.toString() ??
        (isOk ? null : 'Error del servidor (${res.statusCode})');
    return ApiResponse(
      statusCode: res.statusCode,
      ok: isOk,
      data: decoded,
      error: err,
    );
  }
}
