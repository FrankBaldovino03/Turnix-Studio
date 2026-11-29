import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

class SecureStorageService {
  static const _storage = FlutterSecureStorage();

  static const _kToken = 'turnix_mobile_token';
  static const _kRole = 'turnix_mobile_role';
  static const _kUser = 'turnix_mobile_user';
  static const _kStore = 'turnix_mobile_store';
  static const _kWorkerData = 'turnix_mobile_worker_data';
  static const _kThemePalette = 'turnix_mobile_palette';
  static const _kThemeDark = 'turnix_mobile_dark';
  static const _kWorkerNotifRead = 'turnix_worker_notif_read';

  static Future<void> saveSession({
    required String token,
    required String role,
    Map<String, dynamic>? user,
    Map<String, dynamic>? store,
    Map<String, dynamic>? workerData,
  }) async {
    await _storage.write(key: _kToken, value: token);
    await _storage.write(key: _kRole, value: role);
    final prefs = await SharedPreferences.getInstance();
    if (user != null) await prefs.setString(_kUser, jsonEncode(user));
    if (store != null) await prefs.setString(_kStore, jsonEncode(store));
    if (workerData != null) {
      await prefs.setString(_kWorkerData, jsonEncode(workerData));
    }
  }

  static Future<String?> getToken() => _storage.read(key: _kToken);
  static Future<String?> getRole() => _storage.read(key: _kRole);

  static Future<Map<String, dynamic>?> getSavedUser() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kUser);
    if (raw == null || raw.isEmpty) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return null;
    }
  }

  static Future<Map<String, dynamic>?> getSavedStore() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kStore);
    if (raw == null || raw.isEmpty) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return null;
    }
  }

  static Future<Map<String, dynamic>?> getSavedWorkerData() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kWorkerData);
    if (raw == null || raw.isEmpty) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return null;
    }
  }

  static Future<void> saveAdminData(
    Map<String, dynamic> user,
    Map<String, dynamic> store,
  ) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kUser, jsonEncode(user));
    await prefs.setString(_kStore, jsonEncode(store));
  }

  static Future<void> saveWorkerData(Map<String, dynamic> data) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kWorkerData, jsonEncode(data));
  }

  static Future<void> clearSession() async {
    await _storage.delete(key: _kToken);
    await _storage.delete(key: _kRole);
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kUser);
    await prefs.remove(_kStore);
    await prefs.remove(_kWorkerData);
  }

  static Future<void> saveTheme(String palette, bool isDark) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kThemePalette, palette);
    await prefs.setBool(_kThemeDark, isDark);
  }

  static Future<(String, bool)> loadTheme() async {
    final prefs = await SharedPreferences.getInstance();
    return (
      prefs.getString(_kThemePalette) ?? 'purple',
      prefs.getBool(_kThemeDark) ?? true,
    );
  }

  static Future<Set<String>> getWorkerReadNotifs() async {
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getStringList(_kWorkerNotifRead) ?? const <String>[]).toSet();
  }

  static Future<void> saveWorkerReadNotifs(Set<String> keys) async {
    final prefs = await SharedPreferences.getInstance();
    final trimmed = keys.length > 150 ? keys.toList().sublist(keys.length - 100) : keys.toList();
    await prefs.setStringList(_kWorkerNotifRead, trimmed);
  }
}
